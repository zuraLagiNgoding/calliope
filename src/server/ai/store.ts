// Persistence for providers, task routing and AI request history.
import { db } from "../db.ts";
import { notFound } from "../http.ts";
import { deleteApiKey } from "./secrets.ts";
import {
  ModelInfo,
  ProviderOptions,
  type AiRequestRecord,
  type AiTask,
  type AiUsageSummary,
  type Provider,
  type ProviderInput,
  type TaskAssignment,
  type TaskAssignmentInput,
} from "../../shared/ai.ts";
import { nowIso } from "../../shared/domain.ts";

type ProviderRow = {
  id: string;
  name: string;
  protocol: Provider["protocol"];
  base_url: string;
  models_json: string;
  default_model: string | null;
  options_json: string;
  has_key: number;
  created_at: string;
  updated_at: string;
};

const toProvider = (r: ProviderRow): Provider => ({
  id: r.id,
  name: r.name,
  protocol: r.protocol,
  baseUrl: r.base_url,
  models: ModelInfo.array().parse(JSON.parse(r.models_json)),
  defaultModel: r.default_model,
  options: ProviderOptions.parse(JSON.parse(r.options_json)),
  hasKey: r.has_key === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listProviders(): Provider[] {
  return (db.query("SELECT * FROM providers ORDER BY name").all() as ProviderRow[]).map(toProvider);
}

export function getProvider(id: string): Provider {
  const r = db.query("SELECT * FROM providers WHERE id = ?").get(id) as ProviderRow | null;
  if (!r) throw notFound("Provider");
  return toProvider(r);
}

export function createProvider(input: ProviderInput): Provider {
  const id = crypto.randomUUID();
  const now = nowIso();
  db.query(
    `INSERT INTO providers (id, name, protocol, base_url, models_json, default_model, options_json, has_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, input.name, input.protocol, input.baseUrl, JSON.stringify(input.models), input.defaultModel, JSON.stringify(input.options), now, now);
  return getProvider(id);
}

export function updateProvider(id: string, input: ProviderInput): Provider {
  getProvider(id);
  db.query(
    `UPDATE providers SET name = ?, protocol = ?, base_url = ?, models_json = ?, default_model = ?, options_json = ?, updated_at = ? WHERE id = ?`,
  ).run(input.name, input.protocol, input.baseUrl, JSON.stringify(input.models), input.defaultModel, JSON.stringify(input.options), nowIso(), id);
  return getProvider(id);
}

export function setHasKey(id: string, hasKey: boolean): void {
  db.query("UPDATE providers SET has_key = ?, updated_at = ? WHERE id = ?").run(hasKey ? 1 : 0, nowIso(), id);
}

export async function deleteProvider(id: string): Promise<void> {
  getProvider(id);
  db.query("DELETE FROM providers WHERE id = ?").run(id);
  await deleteApiKey(id);
}

type AssignmentRow = { task: AiTask; provider_id: string; model: string; temperature: number | null; max_output_tokens: number };

export function listAssignments(): TaskAssignment[] {
  return (db.query("SELECT * FROM task_assignments").all() as AssignmentRow[]).map((r) => ({
    task: r.task,
    providerId: r.provider_id,
    model: r.model,
    temperature: r.temperature,
    maxOutputTokens: r.max_output_tokens,
  }));
}

export function getAssignment(task: AiTask): TaskAssignment | null {
  return listAssignments().find((a) => a.task === task) ?? null;
}

export function setAssignment(task: AiTask, input: TaskAssignmentInput | null): void {
  if (!input) {
    db.query("DELETE FROM task_assignments WHERE task = ?").run(task);
    return;
  }
  getProvider(input.providerId);
  db.query(
    `INSERT INTO task_assignments (task, provider_id, model, temperature, max_output_tokens) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(task) DO UPDATE SET provider_id = excluded.provider_id, model = excluded.model,
       temperature = excluded.temperature, max_output_tokens = excluded.max_output_tokens`,
  ).run(task, input.providerId, input.model, input.temperature, input.maxOutputTokens);
}

export function recordRequest(r: Omit<AiRequestRecord, "id" | "createdAt">): string {
  const id = crypto.randomUUID();
  db.query(
    `INSERT INTO ai_requests (id, created_at, task, operation, project_id, provider_id, provider_name, model, status, attempts,
       input_tokens, output_tokens, duration_ms, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    nowIso(),
    r.task,
    r.operation,
    r.projectId,
    r.providerId,
    r.providerName,
    r.model,
    r.status,
    r.attempts,
    r.inputTokens,
    r.outputTokens,
    r.durationMs,
    r.error,
  );
  return id;
}

type RequestRow = {
  id: string;
  created_at: string;
  task: AiTask;
  operation: string;
  project_id: string | null;
  provider_id: string | null;
  provider_name: string | null;
  model: string | null;
  status: "ok" | "error";
  attempts: number;
  input_tokens: number;
  output_tokens: number;
  duration_ms: number;
  error: string | null;
};

export function listRequests(limit = 100, projectId?: string): AiRequestRecord[] {
  const rows = (
    projectId
      ? db.query("SELECT * FROM ai_requests WHERE project_id = ? ORDER BY created_at DESC LIMIT ?").all(projectId, limit)
      : db.query("SELECT * FROM ai_requests ORDER BY created_at DESC LIMIT ?").all(limit)
  ) as RequestRow[];
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    task: r.task,
    operation: r.operation,
    projectId: r.project_id,
    providerId: r.provider_id,
    providerName: r.provider_name,
    model: r.model,
    status: r.status,
    attempts: r.attempts,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    durationMs: r.duration_ms,
    error: r.error,
  }));
}

export function usageSummary(): AiUsageSummary[] {
  return db
    .query(
      `SELECT task, COUNT(*) AS requests, SUM(status = 'error') AS errors,
         SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens
       FROM ai_requests GROUP BY task ORDER BY task`,
    )
    .all() as AiUsageSummary[];
}
