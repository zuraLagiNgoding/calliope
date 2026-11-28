// Connection testing and model discovery for configured providers.
import { HttpError } from "../http.ts";
import { adapterFor, ProviderError } from "./adapters.ts";
import { connectionFor } from "./gateway.ts";
import { getProvider } from "./store.ts";
import type { ModelInfo } from "../../shared/ai.ts";

export type ConnectionTest = { ok: boolean; latencyMs: number; method: "list_models" | "completion"; message: string; modelCount: number | null };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function fetchModels(providerId: string): Promise<ModelInfo[]> {
  const p = getProvider(providerId);
  try {
    return await adapterFor(p.protocol).listModels(await connectionFor(p), AbortSignal.timeout(20_000));
  } catch (e) {
    throw new HttpError(502, `Could not list models from ${p.name}: ${errMsg(e)}`);
  }
}

/**
 * Lists models first (costs no tokens). Endpoints without a model listing fall
 * back to a 16-token completion against the default model.
 */
export async function testConnection(providerId: string): Promise<ConnectionTest> {
  const p = getProvider(providerId);
  const conn = await connectionFor(p);
  const adapter = adapterFor(p.protocol);
  const t0 = Date.now();
  try {
    const models = await adapter.listModels(conn, AbortSignal.timeout(20_000));
    return { ok: true, latencyMs: Date.now() - t0, method: "list_models", message: `Connected. ${models.length} models available.`, modelCount: models.length };
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : null;
    if (status === 401 || status === 403 || !p.defaultModel) {
      return { ok: false, latencyMs: Date.now() - t0, method: "list_models", message: errMsg(e), modelCount: null };
    }
  }
  const t1 = Date.now();
  try {
    await adapter.complete(conn, {
      model: p.defaultModel,
      system: "Reply with OK.",
      messages: [{ role: "user", content: "ping" }],
      maxOutputTokens: 16,
      temperature: null,
      json: false,
      signal: AbortSignal.timeout(30_000),
    });
    return { ok: true, latencyMs: Date.now() - t1, method: "completion", message: `Connected (model ${p.defaultModel} responded).`, modelCount: null };
  } catch (e) {
    return { ok: false, latencyMs: Date.now() - t1, method: "completion", message: errMsg(e), modelCount: null };
  }
}
