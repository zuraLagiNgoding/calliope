import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { Scene, Script, emptyScript, estimateSectionDuration, slugifyCharacterId } from "../src/shared/domain.ts";

describe("domain", () => {
  test("empty script is valid", () => {
    expect(Script.safeParse(emptyScript()).success).toBe(true);
  });

  test("scene schema rejects free-text camera values", () => {
    const scene = {
      id: "sc_1",
      title: "Opening",
      durationSec: 4,
      environment: { name: "Harbor" },
      camera: { angle: "a sweeping drone shot", movement: "static" },
      lighting: { preset: "golden_hour" },
    };
    expect(Scene.safeParse(scene).success).toBe(false);
    expect(Scene.safeParse({ ...scene, camera: { angle: "wide", movement: "static" } }).success).toBe(true);
  });

  test("AI-facing JSON schema is representable", () => {
    const js = z.toJSONSchema(Scene.omit({ id: true }), { io: "input" }) as { required?: string[] };
    expect(js.required).toContain("camera");
    expect(js.required).not.toContain("notes");
  });

  test("duration estimate scales with dialogue", () => {
    const words = Array.from({ length: 25 }, () => "word").join(" ");
    expect(estimateSectionDuration({ description: "", dialogue: [{ characterId: null, line: words, direction: "" }] })).toBe(10);
  });

  test("character id slugs are unique and valid", () => {
    const taken = new Set<string>();
    expect(slugifyCharacterId("Ana María", taken)).toBe("ana_maria");
    expect(slugifyCharacterId("Ana María", taken)).toBe("ana_maria_2");
    expect(slugifyCharacterId("42", taken)).toMatch(/^[a-z]/);
  });
});
