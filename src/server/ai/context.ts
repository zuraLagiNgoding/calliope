// Compact text renderings of project data for prompts. Plain screenplay-style
// text is far cheaper in tokens than JSON and models read it just as well.
import type { Character, Scene, Script, ScriptSection } from "../../shared/domain.ts";

export const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);

export function metaBlock(s: Script): string {
  return [
    `Title: ${s.title || "(untitled)"}`,
    s.logline && `Logline: ${s.logline}`,
    s.genre && `Genre: ${s.genre}`,
    s.tone && `Tone: ${s.tone}`,
    `Language: ${s.language}`,
    `Target duration: ${s.targetDurationSec}s`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function castBlock(chars: Character[]): string {
  if (!chars.length) return "Cast: (none)";
  return "Cast (id: name — role):\n" + chars.map((c) => `- ${c.id}: ${c.name}${c.role ? ` — ${c.role}` : ""}`).join("\n");
}

export function castDetailBlock(chars: Character[]): string {
  if (!chars.length) return "Cast: (none)";
  return "Cast:\n" + chars.map((c) => `- ${c.id}: ${c.name}${c.role ? ` (${c.role})` : ""}. ${clip(c.description, 300)}`).join("\n");
}

export function sectionBlock(sec: ScriptSection, chars: Character[]): string {
  const name = (id: string | null) => (id ? (chars.find((c) => c.id === id)?.name ?? id) : "NARRATOR");
  const lines = sec.dialogue.map(
    (d) => `  ${d.characterId ?? "narrator"} (${name(d.characterId)})${d.direction ? ` [${d.direction}]` : ""}: ${d.line}`,
  );
  return [`[${sec.id}] ${sec.heading}`, sec.description && `  ${sec.description}`, ...lines].filter(Boolean).join("\n");
}

export function outlineBlock(sections: ScriptSection[], markId?: string): string {
  return sections.map((s, i) => `${i + 1}. ${s.heading}${s.id === markId ? "   <== TARGET" : ""}`).join("\n");
}

export function sceneBrief(sc: Scene): string {
  return `${sc.title}: ${clip(sc.summary, 200)}`;
}
