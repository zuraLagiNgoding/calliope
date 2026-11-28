// Request bodies exchanged between the UI and the local server.
import { z } from "zod";
import { AssetKind, ProjectSettings } from "./domain.ts";

export const CreateProjectBody = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(""),
  settings: ProjectSettings.partial().default({}),
});

export const UpdateProjectBody = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  settings: ProjectSettings.partial().optional(),
});

export const ImportProjectBody = z.object({ path: z.string().min(1) });
export const ArchiveProjectBody = z.object({ archived: z.boolean() });

export const ScriptBrief = z.object({
  premise: z.string().trim().min(10, "Describe the story in at least a sentence.").max(4000),
  genre: z.string().max(100).default(""),
  tone: z.string().max(200).default(""),
  language: z.string().max(64).default("English"),
  targetDurationSec: z.number().int().min(10).max(3600).default(60),
  characterHints: z.string().max(2000).default(""),
});
export type ScriptBrief = z.infer<typeof ScriptBrief>;

export const REGENERATE_TARGETS = ["synopsis", "characters", "section"] as const;
export const RegenerateScriptBody = z.object({
  target: z.enum(REGENERATE_TARGETS),
  sectionId: z.string().optional(),
  instruction: z.string().max(2000).default(""),
});
export type RegenerateScriptBody = z.infer<typeof RegenerateScriptBody>;

export const GenerateStoryboardBody = z.object({ instruction: z.string().max(2000).default("") });
export const RegenerateSceneBody = z.object({ instruction: z.string().max(2000).default("") });

export const AppSettings = z.object({
  projectsRoot: z.string().min(1),
  /** Explicit executable paths; null = auto-detect. */
  blenderPath: z.string().nullable().default(null),
  ffmpegPath: z.string().nullable().default(null),
});
export type AppSettings = z.infer<typeof AppSettings>;

export type ToolStatus = {
  id: "blender" | "ffmpeg" | "roblox_studio";
  label: string;
  found: boolean;
  path: string | null;
  version: string | null;
  note: string;
};

export type AssetFile = {
  kind: AssetKind;
  name: string;
  relPath: string;
  size: number;
  modifiedAt: string;
};

export type HistoryEntry = { id: string; createdAt: string; reason: string; size: number };

export type ApiError = { error: string; details?: unknown };
