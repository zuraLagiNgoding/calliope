// Storyboard Planner task: script -> scenes, and single-scene regeneration.
// Long scripts are processed in batches of sections so output never has to
// fit one response and each call carries only the context it needs.
import { z } from "zod";
import { HttpError, notFound } from "../http.ts";
import { readDoc, updateDoc } from "../documents.ts";
import { runStructured } from "./gateway.ts";
import { castDetailBlock, clip, metaBlock, sceneBrief, sectionBlock } from "./context.ts";
import { Scene, newId, type Script, type Storyboard } from "../../shared/domain.ts";

const SYSTEM = `You are the Storyboard Planner of a 3D animation studio. You break scripts into shots
("scenes") that a real-time Three.js engine will stage from reusable primitives. For each scene choose
camera angle, camera movement and lighting ONLY from the allowed enum values. List the concrete 3D
assets the scene needs (characters, environment, props, audio) using short reusable names so the same
asset is named identically across scenes. Durations are in seconds and must allow dialogue to be spoken.
Use only the character ids provided; characterId null means narrator or no specific character.`;

const AiScene = Scene.omit({ id: true });
type AiScene = z.infer<typeof AiScene>;

const BATCH_SECTIONS = 6;

function sceneChecks(scenes: AiScene[], charIds: Set<string>, sectionIds: Set<string>): string[] {
  const problems: string[] = [];
  const badChars = new Set<string>();
  const badSections = new Set<string>();
  for (const s of scenes) {
    for (const c of [...s.characters, ...s.actions.map((a) => a.characterId), ...s.dialogue.map((d) => d.characterId)]) {
      if (c && !charIds.has(c)) badChars.add(c);
    }
    if (s.sourceSectionId && !sectionIds.has(s.sourceSectionId)) badSections.add(s.sourceSectionId);
  }
  if (badChars.size) problems.push(`unknown character ids: ${[...badChars].join(", ")}`);
  if (badSections.size) problems.push(`unknown sourceSectionId values: ${[...badSections].join(", ")}`);
  return problems;
}

export async function generateStoryboard(projectId: string, instruction: string, signal?: AbortSignal): Promise<Storyboard> {
  const script = await readDoc(projectId, "script");
  if (!script.sections.length) throw new HttpError(409, "The script has no sections yet. Write or generate the script first.");
  const charIds = new Set(script.characters.map((c) => c.id));
  const scenes: Scene[] = [];
  const note = instruction.trim() ? `\nDirector's note: ${instruction.trim()}` : "";

  for (let i = 0; i < script.sections.length; i += BATCH_SECTIONS) {
    const batch = script.sections.slice(i, i + BATCH_SECTIONS);
    const sectionIds = new Set(batch.map((s) => s.id));
    const last = scenes.at(-1);
    const { data } = await runStructured({
      task: "storyboard_planner",
      operation: "storyboard.generate",
      projectId,
      system: SYSTEM,
      prompt: [
        `Break these script sections into storyboard scenes, in order. Every section yields at least one scene; ` +
          `set sourceSectionId to the section id in brackets. Part ${Math.floor(i / BATCH_SECTIONS) + 1} of ${Math.ceil(
            script.sections.length / BATCH_SECTIONS,
          )}.`,
        metaBlock(script),
        castDetailBlock(script.characters),
        last && `Previous scene (for continuity): ${sceneBrief(last)}`,
        `Sections:\n${batch.map((s) => sectionBlock(s, script.characters)).join("\n\n")}`,
        note,
      ]
        .filter(Boolean)
        .join("\n\n"),
      schema: z.object({ scenes: z.array(AiScene).min(1).max(120) }),
      check: (d) => sceneChecks(d.scenes, charIds, sectionIds),
      ...(signal && { signal }),
    });
    scenes.push(...data.scenes.map((s) => ({ ...s, id: newId("sc") })));
  }

  return updateDoc(projectId, "storyboard", (b) => ({ ...b, scenes }), "Before AI storyboard generation");
}

export async function regenerateScene(projectId: string, sceneId: string, instruction: string, signal?: AbortSignal): Promise<Storyboard> {
  const [script, board] = await Promise.all([readDoc(projectId, "script"), readDoc(projectId, "storyboard")]);
  const idx = board.scenes.findIndex((s) => s.id === sceneId);
  if (idx < 0) throw notFound("Scene");
  const scene = board.scenes[idx]!;
  const source = script.sections.find((s) => s.id === scene.sourceSectionId);
  const prev = board.scenes[idx - 1];
  const next = board.scenes[idx + 1];
  const { id: _omit, ...current } = scene;

  const { data } = await runStructured({
    task: "storyboard_planner",
    operation: "storyboard.regenerate.scene",
    projectId,
    system: SYSTEM,
    prompt: [
      `Regenerate ONE storyboard scene. Keep it consistent with the surrounding scenes and its source section.` +
        (scene.sourceSectionId ? ` Keep sourceSectionId "${scene.sourceSectionId}".` : ""),
      metaBlock(script as Script),
      castDetailBlock(script.characters),
      source && `Source section:\n${sectionBlock(source, script.characters)}`,
      prev && `Previous scene: ${sceneBrief(prev)}`,
      next && `Next scene: ${sceneBrief(next)}`,
      `Current scene:\n${JSON.stringify(current)}`,
      instruction.trim() ? `Director's note: ${clip(instruction.trim(), 2000)}` : "Improve clarity and stageability.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    schema: AiScene,
    check: (d) =>
      sceneChecks(
        [d],
        new Set(script.characters.map((c) => c.id)),
        new Set(script.sections.map((s) => s.id)),
      ),
    ...(signal && { signal }),
  });

  return updateDoc(
    projectId,
    "storyboard",
    (b) => ({ ...b, scenes: b.scenes.map((s) => (s.id === sceneId ? { ...data, id: sceneId } : s)) }),
    `Before AI regeneration of "${scene.title}"`,
  );
}
