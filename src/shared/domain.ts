// Core production domain models. These schemas are the contract for everything
// persisted inside a project folder and for every piece of AI-generated data.
import { z } from "zod";

export const SCHEMA_VERSION = 1;

const id = z.string().min(1).max(64);
const text = (max = 4000) => z.string().max(max);

// ---------------------------------------------------------------- project

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5", "21:9"] as const;
export const AspectRatio = z.enum(ASPECT_RATIOS);
export type AspectRatio = z.infer<typeof AspectRatio>;

export const ProjectSettings = z.object({
  aspectRatio: AspectRatio.default("16:9"),
  width: z.number().int().min(16).max(7680).default(1920),
  height: z.number().int().min(16).max(4320).default(1080),
  fps: z.number().int().min(1).max(120).default(30),
  language: text(64).default("English"),
});
export type ProjectSettings = z.infer<typeof ProjectSettings>;

export const ProjectStatus = z.enum(["active", "archived"]);
export type ProjectStatus = z.infer<typeof ProjectStatus>;

export const ProjectManifest = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id,
  name: z.string().min(1).max(200),
  description: text(2000).default(""),
  status: ProjectStatus.default("active"),
  createdAt: z.string(),
  updatedAt: z.string(),
  settings: ProjectSettings,
});
export type ProjectManifest = z.infer<typeof ProjectManifest>;

/** Manifest plus where it lives on disk. Returned by the API. */
export type ProjectInfo = ProjectManifest & { path: string; lastOpenedAt: string | null };

// ---------------------------------------------------------------- script

export const CharacterRef = z.string().regex(/^[a-z][a-z0-9_]{0,40}$/, "character ids are lowercase snake_case");

export const Character = z.object({
  id: CharacterRef,
  name: z.string().min(1).max(120),
  role: text(200).default(""),
  description: text(2000).default(""),
});
export type Character = z.infer<typeof Character>;

export const DialogueLine = z.object({
  /** null = narrator / voice-over */
  characterId: CharacterRef.nullable(),
  line: z.string().min(1).max(2000),
  direction: text(300).default(""),
});
export type DialogueLine = z.infer<typeof DialogueLine>;

export const ScriptSection = z.object({
  id,
  heading: z.string().min(1).max(300),
  description: text(4000).default(""),
  dialogue: z.array(DialogueLine).max(200).default([]),
  estimatedDurationSec: z.number().min(0).max(3600).default(0),
});
export type ScriptSection = z.infer<typeof ScriptSection>;

export const Script = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  title: text(200).default(""),
  logline: text(600).default(""),
  genre: text(100).default(""),
  language: text(64).default("English"),
  tone: text(200).default(""),
  targetDurationSec: z.number().min(0).max(36000).default(60),
  synopsis: text(12000).default(""),
  characters: z.array(Character).max(100).default([]),
  sections: z.array(ScriptSection).max(300).default([]),
  updatedAt: z.string(),
});
export type Script = z.infer<typeof Script>;

// ---------------------------------------------------------------- storyboard

// Enumerations are deliberately closed: the 3D engine maps each value to a
// reusable camera / lighting primitive instead of interpreting free text.
export const CAMERA_ANGLES = [
  "wide",
  "medium",
  "close_up",
  "extreme_close_up",
  "over_the_shoulder",
  "low_angle",
  "high_angle",
  "birds_eye",
  "pov",
  "dutch",
] as const;
export const CameraAngle = z.enum(CAMERA_ANGLES);
export type CameraAngle = z.infer<typeof CameraAngle>;

export const CAMERA_MOVEMENTS = [
  "static",
  "pan_left",
  "pan_right",
  "tilt_up",
  "tilt_down",
  "dolly_in",
  "dolly_out",
  "truck_left",
  "truck_right",
  "orbit",
  "crane_up",
  "crane_down",
  "handheld",
  "follow",
] as const;
export const CameraMovement = z.enum(CAMERA_MOVEMENTS);
export type CameraMovement = z.infer<typeof CameraMovement>;

export const LIGHTING_PRESETS = [
  "day_exterior",
  "night_exterior",
  "golden_hour",
  "overcast",
  "interior_warm",
  "interior_cool",
  "low_key",
  "high_key",
  "neon",
  "studio",
] as const;
export const LightingPreset = z.enum(LIGHTING_PRESETS);
export type LightingPreset = z.infer<typeof LightingPreset>;

export const SOUND_KINDS = ["music", "sfx", "ambience", "voiceover"] as const;
export const ASSET_KINDS = ["character", "environment", "prop", "audio"] as const;
export const AssetKind = z.enum(ASSET_KINDS);
export type AssetKind = z.infer<typeof AssetKind>;

export const SceneAction = z.object({
  characterId: CharacterRef.nullable(),
  description: z.string().min(1).max(1000),
});

export const SceneDialogue = z.object({
  characterId: CharacterRef.nullable(),
  line: z.string().min(1).max(2000),
});

export const SoundCue = z.object({
  kind: z.enum(SOUND_KINDS),
  description: z.string().min(1).max(500),
});

export const RequiredAsset = z.object({
  kind: AssetKind,
  name: z.string().min(1).max(200),
  notes: text(500).default(""),
});
export type RequiredAsset = z.infer<typeof RequiredAsset>;

export const Scene = z.object({
  id,
  title: z.string().min(1).max(200),
  summary: text(2000).default(""),
  /** Script section this scene was derived from, if any. */
  sourceSectionId: id.nullable().default(null),
  durationSec: z.number().min(0.5).max(600),
  environment: z.object({ name: text(200).default(""), description: text(2000).default("") }),
  characters: z.array(CharacterRef).max(50).default([]),
  actions: z.array(SceneAction).max(100).default([]),
  camera: z.object({ angle: CameraAngle, movement: CameraMovement, notes: text(500).default("") }),
  lighting: z.object({ preset: LightingPreset, notes: text(500).default("") }),
  dialogue: z.array(SceneDialogue).max(200).default([]),
  sound: z.array(SoundCue).max(50).default([]),
  requiredAssets: z.array(RequiredAsset).max(100).default([]),
  notes: text(2000).default(""),
});
export type Scene = z.infer<typeof Scene>;

export const Storyboard = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  scenes: z.array(Scene).max(500).default([]),
  updatedAt: z.string(),
});
export type Storyboard = z.infer<typeof Storyboard>;

// ---------------------------------------------------------------- helpers

export const nowIso = () => new Date().toISOString();

export function emptyScript(language = "English"): Script {
  return Script.parse({ schemaVersion: SCHEMA_VERSION, language, updatedAt: nowIso() });
}

export function emptyStoryboard(): Storyboard {
  return Storyboard.parse({ schemaVersion: SCHEMA_VERSION, updatedAt: nowIso() });
}

/** Rough speaking-rate estimate used when the user has not set durations explicitly. */
export function estimateSectionDuration(section: Pick<ScriptSection, "dialogue" | "description">): number {
  const words = section.dialogue.reduce((n, d) => n + d.line.split(/\s+/).filter(Boolean).length, 0);
  const speech = words / 2.5; // ~150 wpm
  const actionBeat = section.description ? 2 : 0;
  return Math.round((speech + actionBeat) * 10) / 10;
}

export function scriptDuration(script: Script): number {
  return script.sections.reduce(
    (t, s) => t + (s.estimatedDurationSec > 0 ? s.estimatedDurationSec : estimateSectionDuration(s)),
    0,
  );
}

export function storyboardDuration(board: Storyboard): number {
  return board.scenes.reduce((t, s) => t + s.durationSec, 0);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

export function slugifyCharacterId(name: string, taken: Set<string>): string {
  let base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
  if (!/^[a-z]/.test(base)) base = `c_${base}`.replace(/_+$/, "") || "c";
  let candidate = base;
  for (let i = 2; taken.has(candidate); i++) candidate = `${base}_${i}`;
  taken.add(candidate);
  return candidate;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
