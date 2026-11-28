// Protocol adapters. Each adapter translates one provider wire protocol into a
// minimal completion interface. New protocols register here without touching
// the gateway or any task code.
import type { AiProtocol, ModelInfo, Provider } from "../../shared/ai.ts";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type CompletionRequest = {
  model: string;
  system: string;
  messages: ChatMessage[];
  maxOutputTokens: number;
  temperature: number | null;
  /** Ask the provider for native JSON output when the model supports it. */
  json: boolean;
  signal: AbortSignal;
};

export type CompletionResult = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** True when the provider stopped because the output token limit was hit. */
  truncated: boolean;
};

export class ProviderError extends Error {
  constructor(
    message: string,
    public status: number | null,
    public retryable: boolean,
    public retryAfterMs: number | null = null,
  ) {
    super(message);
  }
}

export type ProviderConnection = Pick<Provider, "baseUrl" | "options"> & { apiKey: string | null };

export interface ProviderAdapter {
  complete(conn: ProviderConnection, req: CompletionRequest): Promise<CompletionResult>;
  listModels(conn: ProviderConnection, signal: AbortSignal): Promise<ModelInfo[]>;
}

const trimSlash = (u: string) => u.replace(/\/+$/, "");

async function send(url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if ((e as Error).name === "AbortError" || (e as Error).name === "TimeoutError") throw e;
    throw new ProviderError(`Network error contacting ${new URL(url).host}: ${(e as Error).message}`, null, true);
  }
  const body = await res.text();
  if (!res.ok) {
    let msg = body.slice(0, 600);
    try {
      const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
      msg = (typeof j.error === "string" ? j.error : j.error?.message) ?? j.message ?? msg;
    } catch {
      // keep raw text
    }
    const ra = Number(res.headers.get("retry-after"));
    throw new ProviderError(
      `${res.status} ${res.statusText}: ${msg}`,
      res.status,
      res.status === 408 || res.status === 409 || res.status === 429 || res.status >= 500,
      Number.isFinite(ra) && ra > 0 ? ra * 1000 : null,
    );
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new ProviderError("Provider returned a non-JSON response", res.status, false);
  }
}

const model = (id: string, extra: Partial<ModelInfo> = {}): ModelInfo => ({
  id,
  label: "",
  contextWindow: null,
  maxOutputTokens: null,
  jsonMode: false,
  vision: false,
  ...extra,
});

// ------------------------------------------------------------ OpenAI-compatible

type OpenAIChat = {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

const openai: ProviderAdapter = {
  async complete(conn, req) {
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [{ role: "system", content: req.system }, ...req.messages],
      [conn.options.maxTokensParam]: req.maxOutputTokens,
    };
    if (req.temperature !== null) body.temperature = req.temperature;
    if (req.json) body.response_format = { type: "json_object" };
    const data = (await send(`${trimSlash(conn.baseUrl)}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(conn.apiKey && { authorization: `Bearer ${conn.apiKey}` }),
      },
      body: JSON.stringify(body),
      signal: req.signal,
    })) as OpenAIChat;
    const choice = data.choices?.[0];
    return {
      text: choice?.message?.content ?? "",
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
      truncated: choice?.finish_reason === "length",
    };
  },
  async listModels(conn, signal) {
    const data = (await send(`${trimSlash(conn.baseUrl)}/models`, {
      headers: conn.apiKey ? { authorization: `Bearer ${conn.apiKey}` } : {},
      signal,
    })) as { data?: { id: string }[] };
    return (data.data ?? []).map((m) => model(m.id));
  },
};

// ------------------------------------------------------------ Anthropic-compatible

type AnthropicMessage = {
  content?: { type: string; text?: string }[];
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
};

const anthropicHeaders = (key: string | null) => ({
  "content-type": "application/json",
  "anthropic-version": "2023-06-01",
  ...(key && { "x-api-key": key }),
});

const anthropic: ProviderAdapter = {
  async complete(conn, req) {
    const body: Record<string, unknown> = {
      model: req.model,
      system: req.system,
      messages: req.messages,
      max_tokens: req.maxOutputTokens,
    };
    if (req.temperature !== null) body.temperature = req.temperature;
    const data = (await send(`${trimSlash(conn.baseUrl)}/messages`, {
      method: "POST",
      headers: anthropicHeaders(conn.apiKey),
      body: JSON.stringify(body),
      signal: req.signal,
    })) as AnthropicMessage;
    return {
      text: (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join(""),
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
      truncated: data.stop_reason === "max_tokens",
    };
  },
  async listModels(conn, signal) {
    const data = (await send(`${trimSlash(conn.baseUrl)}/models?limit=1000`, {
      headers: anthropicHeaders(conn.apiKey),
      signal,
    })) as { data?: { id: string; display_name?: string }[] };
    return (data.data ?? []).map((m) => model(m.id, { label: m.display_name ?? "" }));
  },
};

// ------------------------------------------------------------ Gemini-compatible

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  promptFeedback?: { blockReason?: string };
};

const geminiHeaders = (key: string | null) => ({
  "content-type": "application/json",
  ...(key && { "x-goog-api-key": key }),
});

const gemini: ProviderAdapter = {
  async complete(conn, req) {
    const generationConfig: Record<string, unknown> = { maxOutputTokens: req.maxOutputTokens };
    if (req.temperature !== null) generationConfig.temperature = req.temperature;
    if (req.json) generationConfig.responseMimeType = "application/json";
    const modelPath = req.model.startsWith("models/") ? req.model : `models/${req.model}`;
    const data = (await send(`${trimSlash(conn.baseUrl)}/${modelPath}:generateContent`, {
      method: "POST",
      headers: geminiHeaders(conn.apiKey),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: req.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig,
      }),
      signal: req.signal,
    })) as GeminiResponse;
    if (data.promptFeedback?.blockReason) {
      throw new ProviderError(`Request blocked by provider: ${data.promptFeedback.blockReason}`, null, false);
    }
    const cand = data.candidates?.[0];
    const u = data.usageMetadata;
    return {
      text: (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
      truncated: cand?.finishReason === "MAX_TOKENS",
    };
  },
  async listModels(conn, signal) {
    const data = (await send(`${trimSlash(conn.baseUrl)}/models?pageSize=1000`, {
      headers: geminiHeaders(conn.apiKey),
      signal,
    })) as {
      models?: {
        name: string;
        displayName?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }[];
    };
    return (data.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent") ?? true)
      .map((m) =>
        model(m.name.replace(/^models\//, ""), {
          label: m.displayName ?? "",
          contextWindow: m.inputTokenLimit ?? null,
          maxOutputTokens: m.outputTokenLimit ?? null,
          jsonMode: true,
        }),
      );
  },
};

const registry = new Map<AiProtocol, ProviderAdapter>([
  ["openai", openai],
  ["anthropic", anthropic],
  ["gemini", gemini],
]);

/** Custom adapters can be registered for additional protocols. */
export function registerAdapter(protocol: AiProtocol, adapter: ProviderAdapter): void {
  registry.set(protocol, adapter);
}

export function adapterFor(protocol: AiProtocol): ProviderAdapter {
  const a = registry.get(protocol);
  if (!a) throw new ProviderError(`No adapter registered for protocol "${protocol}"`, null, false);
  return a;
}
