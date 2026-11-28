# CALLIOPE — Development Progress

> From Story to Screen.

**Last updated:** 2026-11-28
**Overall status:** Phase 1 (Foundation) complete and verified. Phase 2 not started.
**Current phase:** Phase 2 — 3D Production (next)

---

## How to use this file (for humans and agents)

1. Read `PROMPT.md` (spec), then `docs/ARCHITECTURE.md` (design), then this file.
2. Pick the first unchecked task in **Next development steps**. Mark it `[~]` while working, `[x]` when done and verified.
3. Before finishing a session:
   - `bun run typecheck` and `bun test` must pass; `bun run build` must succeed.
   - Update this file (tasks, known issues, decisions) and keep `README.md` honest — never list planned work as implemented.
4. Architecture changes that deviate from `PROMPT.md` go in **Technical decisions** with the reason.
5. Conventions:
   - Domain/data schemas live only in `src/shared/*` (zod). Server and UI import them; never duplicate types.
   - The UI never talks to the filesystem, database, AI providers or tools directly — add a server route.
   - All AI calls go through `runStructured()` in `src/server/ai/gateway.ts` with a zod schema and, where data references other data, a `check` function.
   - Keep prompts small: use `src/server/ai/context.ts` renderers, send only what the task needs.
   - No fake functionality: unimplemented features are shown as unavailable, not simulated.
   - UI: compact, monochrome, accent only for primary actions/selection/focus, minimal radii, no cards/gradients/glow/emoji.

Legend: `[x]` done · `[~]` in progress · `[ ]` pending

---

## Phase 1 — Foundation ✅

### Application shell
- [x] Bun + Vite + React 19 + TypeScript 7 strict + Tailwind 4 setup
- [x] Local server (`Bun.serve`) bound to 127.0.0.1 with Host (DNS-rebinding) and `X-Calliope` (CSRF) guards
- [x] Router, JSON error handling, static serving of built UI
- [x] Compact sidebar (Projects, Production, Assets, Render Queue, Settings), status bar
- [x] Dark/light theme, resizable panels with persisted layout, toasts, empty/loading/error states
- [x] shadcn-style primitives on Radix (button, inputs, menu, tooltip, badges, notices)

### Project management
- [x] Self-contained project folders (`project.json`, script/, storyboard/, assets/*, scenes/, composition/, renders/, logs/)
- [x] SQLite registry (versioned migrations), last-opened tracking
- [x] Create, open, edit settings (aspect, resolution, fps, language), duplicate (excludes renders/logs), archive/unarchive
- [x] Open existing folder (import), reveal in file manager, remove from list (never deletes files), missing-folder detection
- [x] Atomic JSON writes, per-project write lock, schema validation on read/write
- [x] Document history snapshots before AI overwrites/restores, restore UI (max 50 per document)

### AI provider management & model routing
- [x] Provider CRUD: name, protocol, base URL, models + metadata, default model, timeout, retries, OpenAI token-param option
- [x] API keys in OS credential store (`Bun.secrets`), never returned to UI
- [x] Protocol adapters: OpenAI-, Anthropic-, Gemini-compatible; `registerAdapter` for custom protocols
- [x] Model discovery (`/models`), connection test (list models → 16-token completion fallback)
- [x] Per-task assignment (6 task categories), no silent fallback
- [x] Gateway: retry/backoff (429/5xx/network/timeout, Retry-After), JSON extraction, zod + semantic validation, one repair turn, truncation detection, cancellation
- [x] Token usage tracking + request history (UI: Settings → AI Usage)

### Script Studio
- [x] Structured editor: overview, synopsis, cast (stable ids, usage-aware delete), sections, dialogue lines with directions, reorder/duplicate/delete
- [x] Duration estimate from dialogue (local, no AI)
- [x] Debounced autosave with client-side schema validation; flush before AI actions
- [x] AI: full script from brief (premise, genre, tone, language, duration, character notes)
- [x] AI: targeted rewrite of synopsis / cast / single section with direction

### Storyboard & Scene Planner
- [x] Scene model: id, title, summary, source section, duration, environment, characters, actions, camera angle/movement (enums), lighting preset (enum), dialogue, sound, required assets, notes
- [x] AI: storyboard from script, batched (6 sections per call), source-section + character reference validation
- [x] AI: regenerate a single scene with direction
- [x] Manual: add, insert, edit, reorder, duplicate, delete; copy dialogue from source section
- [x] Storyboard grid with deterministic shot diagrams, compact scene list, duration timeline strip

### Assets & tools (early pieces of Phases 3/4)
- [x] Import files into typed asset folders (extension allow-list per kind), list files
- [x] Storyboard required-assets aggregation with name matching against files
- [x] Detection of Blender, FFmpeg, Roblox Studio + executable overrides
- [x] Render Queue view states honestly that rendering is Phase 4 and shows readiness

### Verification done
- [x] `bun test`: 24 tests (domain schemas, gateway against protocol stubs for all 3 protocols, full production pipeline)
- [x] `bun run typecheck` clean, `bun run build` succeeds
- [x] Manual E2E in headless Chrome: create project via UI, script/storyboard editing views, provider add → fetch models → test → assign → generate script → generate storyboard → usage view, light theme; no console errors

---

## Next development steps

### Phase 2 — 3D Production
- [ ] Add `three` (+ `@types/three`) and decide on React integration (plain Three.js in a component vs `@react-three/fiber`; prefer plain Three.js wrapped in an engine class so Remotion can drive the same engine per frame)
- [ ] Define `SceneConfig` in `src/shared/scene.ts`: stage (environment asset ref, ground, sky), actors (asset ref, transform, character id), camera rig (from angle/movement enums + overrides), lighting rig (from preset + overrides), timeline of animation primitives
- [ ] Persist per-scene config in `<project>/scenes/<sceneId>.json` (server routes + documents.ts kind)
- [ ] Engine module `src/web/engine/` (no React): `createStage(canvas)`, `applyConfig(config)`, `evaluate(timeSec)` — pure function of time for deterministic rendering
- [ ] Camera primitives: map each `CAMERA_ANGLES` value to position/FOV relative to subject; each `CAMERA_MOVEMENTS` value to a time-parameterised path
- [ ] Lighting primitives: map each `LIGHTING_PRESETS` value to a light rig
- [ ] Animation primitives: idle, walk-to, turn-to, look-at, gesture (GLB clip by name), enter/exit; all evaluate(t)
- [ ] Serve project asset files to the UI (GET route with path-escape protection) and load GLB/GLTF via `GLTFLoader`
- [ ] Production: third mode "Stage" with viewport (center), scene list (left), actor/camera/light properties (right), timeline with scrubber/playback (bottom)
- [ ] Character placement (drag on ground plane / numeric transform), camera adjustments, manual overrides persisted
- [ ] "Build stage from storyboard scene" (local, deterministic, no AI) as default config
- [ ] Viewport capture → storyboard thumbnail (`<project>/storyboard/thumbs/<sceneId>.png`)
- [ ] Tests for SceneConfig schema and primitive evaluation determinism

### Phase 3 — Asset Integrations
- [ ] Blender worker: spawn `blender --background --factory-startup --python <script> -- <json>`; job queue with progress, cancel, logs
- [ ] Python scripts (`blender/` folder): import (FBX/OBJ/GLTF) → normalise (scale, origin, up-axis) → export GLB; render preview PNG
- [ ] Asset metadata index (`<project>/assets/index.json`): id, kind, source (file/blender/roblox), animations, bounds, preview
- [ ] Asset library UI: previews, tags, assign asset to storyboard requirement
- [ ] Roblox Studio: documented export workflow (Export Selection → FBX/OBJ), import through Blender normaliser, compatibility notes in UI

### Phase 4 — Video Composition & Rendering
- [ ] Add Remotion; composition that drives the engine with `useCurrentFrame()/fps`
- [ ] Composition timeline model in `src/shared` (`<project>/composition/timeline.json`): scenes, transitions, audio tracks, subtitles, intro/outro
- [ ] Subtitles generated from scene dialogue + durations (local)
- [ ] Audio: voice-over/dialogue files, music, SFX with volume/offset
- [ ] Render worker process (Node + `@remotion/renderer`), persistent queue in SQLite, progress via polling/SSE, cancel/retry, presets, output dir, logs, MP4
- [ ] Render Queue UI (replace the readiness page)

### Phase 5 — AI Orchestration
- [ ] Scene Director task → `SceneConfig` (validated, refers only to known assets/characters)
- [ ] Animation Planner task → primitive timelines
- [ ] Asset Assistant: match requirements to library assets; Blender task planning
- [ ] QA Assistant: continuity checks over storyboard + configs
- [ ] Batch production across scenes with per-scene progress and token budget

### Packaging
- [ ] Tauri v2 shell; server compiled with `bun build --compile` as sidecar; verify `Bun.secrets` and child processes from sidecar

---

## In progress

_Nothing in progress._

---

## Known issues / limitations

- No real AI provider was available in the development environment; provider protocols are verified against local stubs that mirror each API's request/response format. First use against each real provider should be watched (especially Gemini model listing and Anthropic `/models`).
- AI request cancellation aborts the HTTP request; if a provider finishes server-side anyway, its tokens are spent but not recorded.
- Web bundle is ~640 KB minified (single chunk). Code-split per view once the Three.js/Remotion code lands.
- Project import takes a typed path (no native folder picker until the desktop shell).
- On Linux, `Bun.secrets` requires libsecret; without it saving a key fails with a clear error (no plaintext fallback by design).
- Asset matching against storyboard requirements is by normalised file name only.
- Section duration "auto" estimate assumes ~150 wpm and is language-agnostic.
- The storyboard grid's shot diagrams are schematic (derived from data), not renders.

---

## Technical decisions

| Date | Decision | Reason |
| --- | --- | --- |
| 2026-11-28 | Local Bun server + web UI with strict HTTP boundary; Tauri planned as packaging step | Works now without native packaging; same shape Tauri needs (webview + sidecar). Remotion renderer needs a Node/Chromium process either way. See ARCHITECTURE §3. |
| 2026-11-28 | `bun:sqlite` for app DB; project content in JSON files | Projects must be portable and versionable (git-friendly JSON); DB only holds machine-local state. |
| 2026-11-28 | `Bun.secrets` (OS credential store) for API keys, no plaintext fallback | Spec requires secure key storage. |
| 2026-11-28 | zod 4 schemas in `src/shared` as single source of truth; JSON Schema for prompts generated with `z.toJSONSchema(..., { io: "input" })` | One contract for UI, disk and AI output; defaults stay optional for the model. |
| 2026-11-28 | Camera angle/movement, lighting, sound and asset kinds are closed enums | Engine maps enums to reusable primitives; AI cannot emit unrenderable free text. |
| 2026-11-28 | AI identifies characters by stable snake_case ids, validated against the cast with a repair turn | Cross-document references stay consistent without server-side name guessing. |
| 2026-11-28 | One repair turn max; truncation is an error, not repaired | Bounded token cost; truncated JSON cannot be repaired cheaply. |
| 2026-11-28 | Storyboard generation batched by 6 sections | Keeps each response well within output limits; scales to long scripts. |
| 2026-11-28 | Prompts use compact screenplay text, not JSON | Lower token usage for the same information. |
| 2026-11-28 | AI endpoints persist results server-side (with snapshot) and return the new document; client flushes edits first | AI output is never lost if the UI closes; no merge conflicts. |
| 2026-11-28 | Native `<select>` styled as a shadcn-style component instead of Radix Select | Denser, faster, keyboard-native for the many enum fields. |
| 2026-11-28 | Simple view atom instead of a router | Desktop app with five top-level views; no URLs to share. |
| 2026-11-28 | Storyboard thumbnails are deterministic SVG shot diagrams from scene data | Spec requires thumbnails; image generation would be fake/expensive. Viewport captures replace/augment them in Phase 2. |

---

## Implementation notes

- **Ports:** server 4317 (`CALLIOPE_PORT`), Vite dev 5173 (proxies `/api`). The server's allowed Host list includes both.
- **Tests:** `tests/setup.ts` (preloaded via `bunfig.toml`) isolates data dir, DB and credential namespace for the whole test process — Bun runs all test files in one process, so per-file env setup does not work.
- **Autosave:** `src/web/lib/use-doc-draft.ts` — validates locally, debounces 600 ms, throws on invalid drafts so AI actions don't run on stale data.
- **History:** snapshots in `<doc dir>/history/<epoch-ms>.json` with `{ reason, savedAt, data }`.
- **Adding an AI task:** add the task to `AI_TASKS`/`TASK_INFO` (`src/shared/ai.ts`), write a module in `src/server/ai/` that builds a minimal prompt and calls `runStructured`, add a route, then a UI action using `useAiRun`.
- **Adding a provider protocol:** extend `AI_PROTOCOLS`, implement `ProviderAdapter` in `adapters.ts`, register it, add labels/default URL.
- **Windows:** project paths use backslashes; `within()` in `projects.ts` guards path escapes for any file route.
