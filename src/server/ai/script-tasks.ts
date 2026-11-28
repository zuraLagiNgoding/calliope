// Script Writer task: full generation and targeted section regeneration.
import { z } from "zod";
import { HttpError, badRequest } from "../http.ts";
import { readDoc, updateDoc } from "../documents.ts";
import { runStructured } from "./gateway.ts";
import { castBlock, castDetailBlock, clip, metaBlock, outlineBlock, sectionBlock } from "./context.ts";
import { Character, CharacterRef, newId, type Script } from "../../shared/domain.ts";
import type { RegenerateScriptBody, ScriptBrief } from "../../shared/api.ts";

const SYSTEM = `You are the Script Writer of a 3D animation studio that produces short narrative videos.
Write production-ready scripts: every section is one continuous scene that a small team can stage
in a real-time 3D engine with a limited cast and a few environments. Keep visual descriptions
concrete (location, blocking, key actions). Dialogue must sound natural when spoken aloud.
Character ids are lowercase snake_case and must be used consistently. Use characterId null for narration.`;

const AiDialogue = z.object({
  characterId: CharacterRef.nullable(),
  line: z.string().min(1).max(2000),
  direction: z.string().max(300).default(""),
});

const AiSection = z.object({
  heading: z.string().min(1).max(300).describe("Scene heading, e.g. 'EXT. HARBOR - DAWN'"),
  description: z.string().max(4000).describe("Visual action and staging"),
  dialogue: z.array(AiDialogue).max(200),
  estimatedDurationSec: z.number().min(1).max(3600),
});

const AiScript = z.object({
  title: z.string().min(1).max(200),
  logline: z.string().max(600),
  genre: z.string().max(100),
  tone: z.string().max(200),
  synopsis: z.string().max(12000),
  characters: z.array(Character).min(1).max(30),
  sections: z.array(AiSection).min(1).max(80),
});

function checkRefs(knownIds: Set<string>, sections: z.infer<typeof AiSection>[]): string[] {
  const bad = new Set<string>();
  for (const s of sections) for (const d of s.dialogue) if (d.characterId && !knownIds.has(d.characterId)) bad.add(d.characterId);
  return bad.size ? [`dialogue references unknown character ids: ${[...bad].join(", ")}`] : [];
}

const toSection = (s: z.infer<typeof AiSection>) => ({ id: newId("sec"), ...s });

export async function generateScript(projectId: string, brief: ScriptBrief, signal?: AbortSignal): Promise<Script> {
  const prompt = [
    `Write a complete script.`,
    `Premise: ${brief.premise}`,
    brief.genre && `Genre: ${brief.genre}`,
    brief.tone && `Tone: ${brief.tone}`,
    `Language for all text and dialogue: ${brief.language}`,
    `Target duration: ${brief.targetDurationSec} seconds. The sum of section estimatedDurationSec must be close to this.`,
    brief.characterHints && `Character notes: ${brief.characterHints}`,
  ]
    .filter(Boolean)
    .join("\n");

  const { data } = await runStructured({
    task: "script_writer",
    operation: "script.generate",
    projectId,
    system: SYSTEM,
    prompt,
    schema: AiScript,
    check: (d) => {
      const ids = d.characters.map((c) => c.id);
      const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
      return [...(dupes.length ? [`duplicate character ids: ${dupes.join(", ")}`] : []), ...checkRefs(new Set(ids), d.sections)];
    },
    ...(signal && { signal }),
  });

  return updateDoc(
    projectId,
    "script",
    (prev) => ({
      ...prev,
      title: data.title,
      logline: data.logline,
      genre: data.genre || brief.genre,
      tone: data.tone || brief.tone,
      language: brief.language,
      targetDurationSec: brief.targetDurationSec,
      synopsis: data.synopsis,
      characters: data.characters,
      sections: data.sections.map(toSection),
    }),
    "Before AI script generation",
  );
}

export async function regenerateScriptPart(projectId: string, body: RegenerateScriptBody, signal?: AbortSignal): Promise<Script> {
  const script = await readDoc(projectId, "script");
  const instruction = body.instruction.trim() ? `\nDirector's note: ${body.instruction.trim()}` : "";
  const base = { task: "script_writer" as const, projectId, system: SYSTEM, ...(signal && { signal }) };

  if (body.target === "synopsis") {
    const { data } = await runStructured({
      ...base,
      operation: "script.regenerate.synopsis",
      prompt: `Rewrite the synopsis of this script.\n\n${metaBlock(script)}\n\n${castBlock(script.characters)}\n\nOutline:\n${outlineBlock(
        script.sections,
      )}\n\nCurrent synopsis:\n${clip(script.synopsis, 4000) || "(empty)"}${instruction}`,
      schema: z.object({ synopsis: z.string().min(1).max(12000) }),
    });
    return updateDoc(projectId, "script", (s) => ({ ...s, synopsis: data.synopsis }), "Before AI synopsis rewrite");
  }

  if (body.target === "characters") {
    const used = new Set(script.sections.flatMap((s) => s.dialogue.map((d) => d.characterId).filter((x): x is string => !!x)));
    const { data } = await runStructured({
      ...base,
      operation: "script.regenerate.characters",
      prompt:
        `Rewrite the cast descriptions for this script. Keep every existing id that is used in dialogue: ${[...used].join(", ") || "(none)"}. ` +
        `You may refine names, roles and descriptions, and add characters if the story needs them.\n\n${metaBlock(script)}\n\nSynopsis:\n${clip(
          script.synopsis,
          3000,
        )}\n\n${castDetailBlock(script.characters)}${instruction}`,
      schema: z.object({ characters: z.array(Character).min(1).max(30) }),
      check: (d) => {
        const ids = new Set(d.characters.map((c) => c.id));
        const missing = [...used].filter((u) => !ids.has(u));
        return missing.length ? [`characters used in dialogue were removed: ${missing.join(", ")}`] : [];
      },
    });
    return updateDoc(projectId, "script", (s) => ({ ...s, characters: data.characters }), "Before AI cast rewrite");
  }

  const idx = script.sections.findIndex((s) => s.id === body.sectionId);
  if (idx < 0) throw badRequest("Section not found");
  const target = script.sections[idx]!;
  const prev = script.sections[idx - 1];
  const next = script.sections[idx + 1];
  const known = new Set(script.characters.map((c) => c.id));
  if (!known.size) throw new HttpError(409, "Add at least one character before regenerating a section.");

  const { data } = await runStructured({
    ...base,
    operation: "script.regenerate.section",
    prompt: [
      `Rewrite ONE section of this script (marked TARGET). Keep continuity with its neighbours. Only use the cast ids listed.`,
      metaBlock(script),
      `Synopsis: ${clip(script.synopsis, 1500)}`,
      castBlock(script.characters),
      `Outline:\n${outlineBlock(script.sections, target.id)}`,
      prev && `Previous section:\n${sectionBlock(prev, script.characters)}`,
      `TARGET section (current version):\n${sectionBlock(target, script.characters)}`,
      next && `Next section (heading and action only): ${next.heading} — ${clip(next.description, 400)}`,
      instruction,
    ]
      .filter(Boolean)
      .join("\n\n"),
    schema: AiSection,
    check: (d) => checkRefs(known, [d]),
  });

  return updateDoc(
    projectId,
    "script",
    (s) => ({ ...s, sections: s.sections.map((x) => (x.id === target.id ? { ...data, id: target.id } : x)) }),
    `Before AI rewrite of "${target.heading}"`,
  );
}
