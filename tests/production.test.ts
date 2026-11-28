// End-to-end production pipeline (projects -> script -> storyboard) through
// the real task code, with the AI provider replaced by a local protocol stub.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dataDir = process.env.CALLIOPE_DATA_DIR!;

const { updateSettings } = await import("../src/server/settings.ts");
const projects = await import("../src/server/projects.ts");
const docs = await import("../src/server/documents.ts");
const store = await import("../src/server/ai/store.ts");
const { generateScript, regenerateScriptPart } = await import("../src/server/ai/script-tasks.ts");
const { generateStoryboard, regenerateScene } = await import("../src/server/ai/storyboard-tasks.ts");
const { ProviderInput } = await import("../src/shared/ai.ts");

let prompts: string[] = [];
let replies: unknown[] = [];
const stub = Bun.serve({
  port: 0,
  async fetch(req) {
    const body = (await req.json()) as { messages: { content: string }[] };
    prompts.push(body.messages.at(-1)!.content);
    const next = replies.shift();
    const content = typeof next === "string" ? next : JSON.stringify(next);
    return Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50 } });
  },
});

beforeAll(() => {
  updateSettings({ projectsRoot: join(dataDir, "projects") });
  const provider = store.createProvider(ProviderInput.parse({ name: "stub", protocol: "openai", baseUrl: `http://127.0.0.1:${stub.port}/v1` }));
  for (const task of ["script_writer", "storyboard_planner"] as const) {
    store.setAssignment(task, { providerId: provider.id, model: "m", temperature: null, maxOutputTokens: 4000 });
  }
});

const section = (n: number, who: string | null = "ana") => ({
  heading: `EXT. PLACE ${n} - DAY`,
  description: `Action ${n}`,
  dialogue: [{ characterId: who, line: `Line ${n}` }],
  estimatedDurationSec: 5,
});
const scene = (n: number, src: string) => ({
  title: `Shot ${n}`,
  durationSec: 3,
  sourceSectionId: src,
  environment: { name: "Place" },
  characters: ["ana"],
  camera: { angle: "wide", movement: "static" },
  lighting: { preset: "day_exterior" },
  requiredAssets: [{ kind: "character", name: "Ana" }],
});

afterAll(() => {
  stub.stop(true);
});

describe("production pipeline", () => {
  let pid = "";

  test("project scaffold is self-contained", async () => {
    const p = await projects.createProject({ name: "Pipeline Test", description: "", settings: {} });
    pid = p.id;
    for (const d of ["script", "storyboard", "assets/characters", "assets/audio", "scenes", "composition", "renders", "logs"]) {
      expect(existsSync(join(p.path, d))).toBe(true);
    }
    expect(existsSync(join(p.path, "project.json"))).toBe(true);
  });

  test("script generation validates references and snapshots history", async () => {
    prompts = [];
    replies = [
      // First reply references an unknown character -> repair turn.
      { title: "T", logline: "L", genre: "Drama", tone: "Calm", synopsis: "S", characters: [{ id: "ana", name: "Ana" }], sections: [section(1, "bob")] },
      {
        title: "T",
        logline: "L",
        genre: "Drama",
        tone: "Calm",
        synopsis: "S",
        characters: [{ id: "ana", name: "Ana" }],
        sections: Array.from({ length: 7 }, (_, i) => section(i + 1)),
      },
    ];
    const s = await generateScript(pid, { premise: "A test premise.", genre: "", tone: "", language: "English", targetDurationSec: 35, characterHints: "" });
    expect(prompts.length).toBe(2);
    expect(prompts[1]).toContain("unknown character ids: bob");
    expect(s.sections.length).toBe(7);
    expect(new Set(s.sections.map((x) => x.id)).size).toBe(7);
    expect((await docs.listHistory(pid, "script")).length).toBe(1);
  });

  test("section rewrite sends only local context and replaces one section", async () => {
    const before = await docs.readDoc(pid, "script");
    const target = before.sections[3]!;
    prompts = [];
    replies = [{ heading: "NEW HEADING", description: "New action", dialogue: [{ characterId: "ana", line: "New line" }], estimatedDurationSec: 6 }];
    const after = await regenerateScriptPart(pid, { target: "section", sectionId: target.id, instruction: "darker" });
    expect(after.sections[3]!.heading).toBe("NEW HEADING");
    expect(after.sections[3]!.id).toBe(target.id);
    expect(after.sections[2]).toEqual(before.sections[2]!);
    // Selective context: neighbours' dialogue beyond the previous section is not sent.
    expect(prompts[0]).toContain("darker");
    expect(prompts[0]).not.toContain("Line 6");
    expect(prompts[0]).not.toContain("Line 2");
  });

  test("storyboard generation is batched and sourceSectionIds are validated", async () => {
    const script = await docs.readDoc(pid, "script");
    const first = script.sections.slice(0, 6);
    const last = script.sections[6]!;
    prompts = [];
    replies = [{ scenes: first.map((s, i) => scene(i + 1, s.id)) }, { scenes: [scene(7, "sec_bogus")] }, { scenes: [scene(7, last.id)] }];
    const board = await generateStoryboard(pid, "");
    expect(prompts.length).toBe(3); // 2 batches + 1 repair
    expect(prompts[0]).toContain("Part 1 of 2");
    expect(prompts[2]).toContain("unknown sourceSectionId");
    expect(board.scenes.length).toBe(7);
    expect(board.scenes[6]!.sourceSectionId).toBe(last.id);
  });

  test("scene regeneration keeps id and position", async () => {
    const before = await docs.readDoc(pid, "storyboard");
    const target = before.scenes[2]!;
    replies = [{ ...scene(99, target.sourceSectionId!), title: "Regenerated", camera: { angle: "close_up", movement: "dolly_in" } }];
    const after = await regenerateScene(pid, target.id, "closer");
    expect(after.scenes[2]!.id).toBe(target.id);
    expect(after.scenes[2]!.title).toBe("Regenerated");
    expect(after.scenes.length).toBe(before.scenes.length);
  });

  test("history restore round-trips", async () => {
    const history = await docs.listHistory(pid, "storyboard");
    expect(history.length).toBe(2);
    const restored = await docs.restoreHistory(pid, "storyboard", history[0]!.id);
    expect(restored.scenes[2]!.title).not.toBe("Regenerated");
  });

  test("duplicate excludes renders and gets a new id", async () => {
    const src = await projects.getProject(pid);
    await Bun.write(join(src.path, "renders", "out.mp4"), "x");
    const copy = await projects.duplicateProject(pid);
    expect(copy.id).not.toBe(pid);
    expect(readdirSync(join(copy.path, "renders")).length).toBe(0);
    expect((await docs.readDoc(copy.id, "storyboard")).scenes.length).toBe(7);
  });

  test("usage is tracked per task", () => {
    const usage = store.usageSummary();
    expect(usage.find((u) => u.task === "storyboard_planner")!.inputTokens).toBe(400);
    expect(store.listRequests(50, pid).every((r) => r.status === "ok")).toBe(true);
  });
});
