// AI provider configuration, task routing and request-history models.
import { z } from "zod";

export const AI_PROTOCOLS = ["openai", "anthropic", "gemini"] as const;
export const AiProtocol = z.enum(AI_PROTOCOLS);
export type AiProtocol = z.infer<typeof AiProtocol>;

export const PROTOCOL_LABELS: Record<AiProtocol, string> = {
  openai: "OpenAI-compatible",
  anthropic: "Anthropic-compatible",
  gemini: "Gemini-compatible",
};

/** Suggested base URLs only; users can point any protocol at any compatible endpoint. */
export const PROTOCOL_DEFAULT_BASE_URL: Record<AiProtocol, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

export const ModelInfo = z.object({
  id: z.string().min(1).max(200),
  label: z.string().max(200).default(""),
  contextWindow: z.number().int().positive().nullable().default(null),
  maxOutputTokens: z.number().int().positive().nullable().default(null),
  /** Provider supports a native JSON output mode for this model. */
  jsonMode: z.boolean().default(false),
  vision: z.boolean().default(false),
});
export type ModelInfo = z.infer<typeof ModelInfo>;

export const ProviderOptions = z.object({
  /** OpenAI protocol only: newer OpenAI models require max_completion_tokens. */
  maxTokensParam: z.enum(["max_tokens", "max_completion_tokens"]).default("max_tokens"),
  timeoutSec: z.number().int().min(5).max(900).default(180),
  maxRetries: z.number().int().min(0).max(6).default(2),
});
export type ProviderOptions = z.infer<typeof ProviderOptions>;

export const ProviderInput = z.object({
  name: z.string().min(1).max(100),
  protocol: AiProtocol,
  baseUrl: z.url().max(500),
  models: z.array(ModelInfo).max(500).default([]),
  defaultModel: z.string().max(200).nullable().default(null),
  options: ProviderOptions.default(ProviderOptions.parse({})),
});
export type ProviderInput = z.infer<typeof ProviderInput>;

export type Provider = ProviderInput & {
  id: string;
  hasKey: boolean;
  createdAt: string;
  updatedAt: string;
};

export const AI_TASKS = [
  "script_writer",
  "storyboard_planner",
  "scene_director",
  "asset_assistant",
  "animation_planner",
  "qa_assistant",
] as const;
export const AiTask = z.enum(AI_TASKS);
export type AiTask = z.infer<typeof AiTask>;

export const TASK_INFO: Record<AiTask, { label: string; description: string; implemented: boolean }> = {
  script_writer: { label: "Script Writer", description: "Full scripts and section rewrites.", implemented: true },
  storyboard_planner: { label: "Storyboard Planner", description: "Script to scene breakdown, scene regeneration.", implemented: true },
  scene_director: { label: "Scene Director", description: "3D scene configuration from storyboard scenes.", implemented: false },
  asset_assistant: { label: "Asset Assistant", description: "Asset matching and Blender task planning.", implemented: false },
  animation_planner: { label: "Animation Planner", description: "Animation primitive sequencing.", implemented: false },
  qa_assistant: { label: "QA Assistant", description: "Continuity and consistency checks.", implemented: false },
};

export const TaskAssignmentInput = z.object({
  providerId: z.string().min(1),
  model: z.string().min(1).max(200),
  temperature: z.number().min(0).max(2).nullable().default(null),
  maxOutputTokens: z.number().int().min(256).max(200000).default(8192),
});
export type TaskAssignmentInput = z.infer<typeof TaskAssignmentInput>;
export type TaskAssignment = TaskAssignmentInput & { task: AiTask };

export type AiRequestStatus = "ok" | "error";

export type AiRequestRecord = {
  id: string;
  createdAt: string;
  task: AiTask;
  operation: string;
  projectId: string | null;
  providerId: string | null;
  providerName: string | null;
  model: string | null;
  status: AiRequestStatus;
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  error: string | null;
};

export type AiUsageSummary = {
  task: AiTask;
  requests: number;
  errors: number;
  inputTokens: number;
  outputTokens: number;
};
