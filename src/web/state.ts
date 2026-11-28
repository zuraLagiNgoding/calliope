// UI state (jotai). Server data lives in TanStack Query, not here.
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

export type View = "projects" | "production" | "assets" | "render" | "settings";
export const viewAtom = atomWithStorage<View>("calliope:view", "projects");
export const currentProjectIdAtom = atomWithStorage<string | null>("calliope:project", null);
export const themeAtom = atomWithStorage<"dark" | "light">("calliope:theme", "dark");

export type ProductionMode = "script" | "storyboard";
export const productionModeAtom = atomWithStorage<ProductionMode>("calliope:production-mode", "script");

/** Selected item in the script outline: "overview" | "synopsis" | "cast" | section id. */
export const scriptSelectionAtom = atom<string>("overview");
export const sceneSelectionAtom = atom<string | null>(null);

export type SettingsTab = "general" | "providers" | "models" | "usage" | "tools";
export const settingsTabAtom = atomWithStorage<SettingsTab>("calliope:settings-tab", "providers");
