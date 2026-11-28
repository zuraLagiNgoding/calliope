// The AI Gateway: the only place in the app that talks to AI providers.
//
//   task -> model assignment -> provider + key -> adapter (with retry policy)
//        -> JSON extraction -> schema + semantic validation -> (one repair turn)
//        -> request history
//
// Callers pass a schema and a deliberately small prompt; they never see
// provider details. Rendering and local production never go through here.
import { z } from "zod";
import { HttpError, formatZodError } from "../http.ts";
import { adapterFor, ProviderError, type ChatMessage, type CompletionResult, type ProviderConnection } from "./adapters.ts";
import { getApiKey } from "./secrets.ts";
import { getAssignment, getProvider, recordRequest } from "./store.ts";
import { TASK_INFO, type AiTask, type Provider } from "../../shared/ai.ts";

export type StructuredRequest<T> = {
  task: AiTask;
  /** Short operation label for request history, e.g. "script.generate". */
  operation: string;
  projectId: string | null;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** Semantic checks beyond the schema (cross references etc). Return problems. */
  check?: (data: T) => string[];
  signal?: AbortSignal;
};

export type StructuredResult<T> = { data: T; requestId: string; inputTokens: number; outputTokens: number };

const MAX_REPAIRS = 1;

export async function connectionFor(provider: Provider): Promise<ProviderConnection> {
  return { baseUrl: provider.baseUrl, options: provider.options, apiKey: provider.hasKey ? await getApiKey(provider.id) : null };
}

/** Extracts the first JSON object from model output, tolerating code fences and prose. */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const candidate = fenced ? fenced[1]!.trim() : t;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new SyntaxError("No JSON object found in model output");
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    });
  });

function jsonInstructions(schema: z.ZodType): string {
  // "input" mode keeps defaulted fields optional so the model can omit them.
  const js = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return (
    "\n\nOUTPUT FORMAT: respond with exactly one JSON object and nothing else (no markdown, no commentary). " +
    "It must validate against this JSON Schema:\n" +
    JSON.stringify(js)
  );
}

export async function runStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
  const label = TASK_INFO[req.task].label;
  const assignment = getAssignment(req.task);
  if (!assignment) throw new HttpError(409, `No model is assigned to ${label}. Assign one in Settings → AI Models.`);
  const provider = getProvider(assignment.providerId);
  const conn = await connectionFor(provider);
  const adapter = adapterFor(provider.protocol);
  const modelInfo = provider.models.find((m) => m.id === assignment.model);
  const started = Date.now();
  let attempts = 0;
  let inputTokens = 0;
  let outputTokens = 0;

  const log = (status: "ok" | "error", error: string | null) =>
    recordRequest({
      task: req.task,
      operation: req.operation,
      projectId: req.projectId,
      providerId: provider.id,
      providerName: provider.name,
      model: assignment.model,
      status,
      attempts,
      inputTokens,
      outputTokens,
      durationMs: Date.now() - started,
      error,
    });

  const call = async (messages: ChatMessage[]): Promise<CompletionResult> => {
    for (let retry = 0; ; retry++) {
      attempts++;
      const timeout = AbortSignal.timeout(provider.options.timeoutSec * 1000);
      const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
      try {
        const res = await adapter.complete(conn, {
          model: assignment.model,
          system: req.system + jsonInstructions(req.schema),
          messages,
          maxOutputTokens: assignment.maxOutputTokens,
          temperature: assignment.temperature,
          json: modelInfo?.jsonMode ?? false,
          signal,
        });
        inputTokens += res.inputTokens;
        outputTokens += res.outputTokens;
        return res;
      } catch (e) {
        if (req.signal?.aborted) throw new HttpError(499, "Request cancelled");
        if ((e as Error).name === "TimeoutError") {
          if (retry < provider.options.maxRetries) continue;
          throw new HttpError(504, `${provider.name} did not respond within ${provider.options.timeoutSec}s`);
        }
        if (e instanceof ProviderError && e.retryable && retry < provider.options.maxRetries) {
          const backoff = Math.min(30_000, e.retryAfterMs ?? 1000 * 2 ** retry + Math.random() * 250);
          await sleep(backoff, req.signal);
          continue;
        }
        if (e instanceof ProviderError) throw new HttpError(502, `${provider.name}: ${e.message}`);
        throw e;
      }
    }
  };

  try {
    const messages: ChatMessage[] = [{ role: "user", content: req.prompt }];
    for (let repair = 0; ; repair++) {
      const res = await call(messages);
      if (res.truncated) {
        throw new HttpError(
          502,
          `${label} output hit the ${assignment.maxOutputTokens}-token limit and was cut off. Raise "Max output tokens" for this task in Settings → AI Models.`,
        );
      }
      let problems: string[];
      let data: T | undefined;
      try {
        const parsed = req.schema.safeParse(extractJson(res.text));
        if (parsed.success) {
          data = parsed.data;
          problems = req.check?.(parsed.data) ?? [];
        } else {
          problems = [formatZodError(parsed.error, 12)];
        }
      } catch (e) {
        problems = [(e as Error).message];
      }
      if (data !== undefined && problems.length === 0) {
        const requestId = log("ok", null);
        return { data, requestId, inputTokens, outputTokens };
      }
      if (repair >= MAX_REPAIRS) {
        throw new HttpError(502, `${label} returned data that failed validation: ${problems.join("; ").slice(0, 800)}`);
      }
      // One repair turn: the model sees its own output plus the specific problems.
      messages.push(
        { role: "assistant", content: res.text },
        { role: "user", content: `That output is invalid: ${problems.join("; ")}. Return the corrected JSON object only.` },
      );
    }
  } catch (e) {
    log("error", (e as Error).message);
    throw e;
  }
}
