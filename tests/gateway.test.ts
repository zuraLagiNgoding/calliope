// Exercises the AI Gateway against a local HTTP stub that speaks each
// provider protocol. Isolation (data dir, database, secrets) comes from tests/setup.ts.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";

const { runStructured, extractJson } = await import("../src/server/ai/gateway.ts");
const store = await import("../src/server/ai/store.ts");
const { setApiKey, deleteApiKey } = await import("../src/server/ai/secrets.ts");
const { ProviderInput } = await import("../src/shared/ai.ts");

type Captured = { path: string; headers: Headers; body: Record<string, unknown> };
let captured: Captured[] = [];
let replies: (() => Response)[] = [];

const stub = Bun.serve({
  port: 0,
  async fetch(req) {
    captured.push({ path: new URL(req.url).pathname, headers: req.headers, body: (await req.json()) as Record<string, unknown> });
    const next = replies.shift();
    return next ? next() : new Response("no reply queued", { status: 500 });
  },
});
const base = `http://127.0.0.1:${stub.port}`;

const openaiReply = (content: string, finish = "stop") => () =>
  Response.json({ choices: [{ message: { content }, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
const anthropicReply = (text: string) => () =>
  Response.json({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 7, output_tokens: 3 } });
const geminiReply = (text: string) => () =>
  Response.json({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2 } });

const schema = z.object({ title: z.string().min(1), n: z.number() });

function provider(protocol: "openai" | "anthropic" | "gemini", path: string) {
  const p = store.createProvider(
    ProviderInput.parse({ name: `stub-${protocol}`, protocol, baseUrl: `${base}${path}`, options: { maxRetries: 2, timeoutSec: 10 } }),
  );
  store.setAssignment("script_writer", { providerId: p.id, model: "m1", temperature: 0.5, maxOutputTokens: 1000 });
  return p;
}

const run = () =>
  runStructured({ task: "script_writer", operation: "test", projectId: null, system: "sys", prompt: "hello", schema });

beforeAll(() => {
  captured = [];
  replies = [];
});

afterAll(async () => {
  stub.stop(true);
  for (const p of store.listProviders()) await deleteApiKey(p.id);
});

describe("extractJson", () => {
  test("handles fences and surrounding prose", () => {
    expect(extractJson('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here: {"a":{"b":2}} done')).toEqual({ a: { b: 2 } });
    expect(() => extractJson("no json")).toThrow();
  });
});

describe("runStructured", () => {
  test("OpenAI protocol: wire format, auth, usage", async () => {
    const p = provider("openai", "/v1");
    await setApiKey(p.id, "sk-openai");
    store.setHasKey(p.id, true);
    captured = [];
    replies = [openaiReply('{"title":"A","n":1}')];
    const res = await run();
    expect(res.data).toEqual({ title: "A", n: 1 });
    expect(res.inputTokens).toBe(10);
    const c = captured[0]!;
    expect(c.path).toBe("/v1/chat/completions");
    expect(c.headers.get("authorization")).toBe("Bearer sk-openai");
    expect(c.body.max_tokens).toBe(1000);
    expect((c.body.messages as { role: string }[])[0]!.role).toBe("system");
  });

  test("retries 429 then succeeds", async () => {
    provider("openai", "/v1");
    captured = [];
    replies = [() => new Response('{"error":{"message":"slow down"}}', { status: 429, headers: { "retry-after": "0" } }), openaiReply('{"title":"B","n":2}')];
    const res = await run();
    expect(res.data.title).toBe("B");
    expect(captured.length).toBe(2);
  });

  test("does not retry 400", async () => {
    provider("openai", "/v1");
    captured = [];
    replies = [() => new Response('{"error":{"message":"bad model"}}', { status: 400 })];
    await expect(run()).rejects.toThrow(/bad model/);
    expect(captured.length).toBe(1);
  });

  test("repair turn fixes invalid output", async () => {
    provider("openai", "/v1");
    captured = [];
    replies = [openaiReply('{"title":"","n":"x"}'), openaiReply('{"title":"C","n":3}')];
    const res = await run();
    expect(res.data.title).toBe("C");
    const second = captured[1]!.body.messages as { role: string; content: string }[];
    expect(second.at(-1)!.content).toContain("invalid");
  });

  test("gives up after one failed repair", async () => {
    provider("openai", "/v1");
    replies = [openaiReply("not json"), openaiReply("still not json")];
    await expect(run()).rejects.toThrow(/failed validation/);
  });

  test("truncated output is reported, not repaired", async () => {
    provider("openai", "/v1");
    captured = [];
    replies = [openaiReply('{"title":"', "length")];
    await expect(run()).rejects.toThrow(/token limit/);
    expect(captured.length).toBe(1);
  });

  test("Anthropic protocol", async () => {
    const p = provider("anthropic", "/v1");
    await setApiKey(p.id, "sk-ant");
    store.setHasKey(p.id, true);
    captured = [];
    replies = [anthropicReply('{"title":"D","n":4}')];
    const res = await run();
    expect(res.data.n).toBe(4);
    const c = captured[0]!;
    expect(c.path).toBe("/v1/messages");
    expect(c.headers.get("x-api-key")).toBe("sk-ant");
    expect(c.headers.get("anthropic-version")).toBe("2023-06-01");
    expect(c.body.system).toContain("sys");
    expect(c.body.max_tokens).toBe(1000);
  });

  test("Gemini protocol", async () => {
    provider("gemini", "/v1beta");
    captured = [];
    replies = [geminiReply('{"title":"E","n":5}')];
    const res = await run();
    expect(res.data.title).toBe("E");
    expect(captured[0]!.path).toBe("/v1beta/models/m1:generateContent");
    expect(captured[0]!.headers.get("x-goog-api-key")).toBeNull(); // no key configured
  });

  test("records request history and usage", () => {
    const rows = store.listRequests(100);
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.some((r) => r.status === "error")).toBe(true);
    const usage = store.usageSummary().find((u) => u.task === "script_writer")!;
    expect(usage.inputTokens).toBeGreaterThan(0);
  });

  test("unassigned task is a clear error", async () => {
    await expect(
      runStructured({ task: "qa_assistant", operation: "t", projectId: null, system: "", prompt: "", schema }),
    ).rejects.toThrow(/No model is assigned to QA Assistant/);
  });
});
