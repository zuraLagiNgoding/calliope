# Calliope Architecture

This document records the architecture of Calliope and the reasoning behind it.
`PROMPT.md` is the product specification; deviations from it are recorded here
and in `PROGRESS.md` under *Technical decisions*.

## 1. Principles

1. **AI plans, the machine produces.** AI models write scripts and produce
   structured, schema-validated production data. They never render frames,
   write engine code at runtime, or receive footage or 3D assets.
2. **Local first.** Projects, assets, rendering and editing work offline. AI is
   optional and only invoked for explicit user actions.
3. **Adapters at every engine boundary.** AI providers, 3D tools (Blender,
   Roblox Studio), the scene engine (Three.js) and the compositor (Remotion)
   are reached through narrow interfaces so each can be replaced.
4. **Closed vocabularies for production data.** Camera angles, movements,
   lighting presets, sound and asset kinds are enums. The 3D engine maps each
   value to a reusable primitive; free text is only used for notes.

## 2. Process model

```
┌───────────────────────────── user machine ─────────────────────────────┐
│                                                                        │
│  UI (React, browser / future Tauri webview)                            │
│      │  HTTP + JSON, 127.0.0.1 only, X-Calliope header on writes       │
│      ▼                                                                 │
│  Calliope server (Bun)                                                 │
│   ├─ projects / documents  ──► project folders (JSON, assets, renders) │
│   ├─ app database (SQLite) ──► registry, providers, routing, history   │
│   ├─ secrets               ──► OS credential store (Bun.secrets)       │
│   ├─ AI gateway            ──► provider APIs (only on explicit actions)│
│   ├─ tool detection        ──► Blender / FFmpeg / Roblox Studio        │
│   └─ (Phase 3/4) workers   ──► blender --background, Remotion renderer │
└────────────────────────────────────────────────────────────────────────┘
```

The UI never touches the filesystem, database, keys or providers directly. All
heavy or privileged work happens in the server process; long-running work
(Blender, rendering) will run in child processes so neither the UI nor the
server event loop blocks.

### Security of the local server

* Binds to `127.0.0.1` only.
* Rejects requests whose `Host` header is not localhost (DNS-rebinding guard).
* Every non-GET request must carry `X-Calliope: 1`. Browsers cannot send a
  custom header cross-origin without a CORS preflight, which the server never
  grants, so other websites cannot drive the API (CSRF guard).
* API keys are stored in the OS credential store and never returned to the UI.

## 3. Desktop shell evaluation

| Option | Local processes | Filesystem | Remotion rendering | Bundle size | Notes |
| --- | --- | --- | --- | --- | --- |
| **Tauri v2** | yes (sidecar) | yes | via Node/Bun sidecar | small (system webview) | Rust toolchain available here (1.90). |
| Electron | yes | yes | in-process Node | large (~150 MB) | Simplest Node integration. |
| Local server + browser | yes | yes | yes | none | Works today, no packaging. |

**Decision:** the application is built as a *local server + web UI* with a
strict HTTP boundary. This is exactly the shape Tauri needs (UI in a webview,
privileged work in a sidecar compiled with `bun build --compile`), so adding
the Tauri shell is a packaging step rather than a rewrite. Tauri is the planned
shell; Electron is the fallback if the Remotion renderer cannot run reliably as
a sidecar. Until the shell lands, Calliope runs in the browser at
`http://127.0.0.1:4317`.

## 4. Data architecture

### App database (machine-local)

`%APPDATA%/Calliope/calliope.db` (or platform equivalent), SQLite with
versioned migrations (`PRAGMA user_version`):

| Table | Purpose |
| --- | --- |
| `projects` | id → folder path, last opened. Content stays in the folder. |
| `settings` | projects root, executable overrides. |
| `providers` | protocol, base URL, model metadata, request policy, `has_key` flag. |
| `task_assignments` | AI task → provider + model + temperature + max output tokens. |
| `ai_requests` | one row per AI operation: tokens, attempts, duration, error. |

### Project folder (portable)

```
<project>/
├── project.json            manifest: id, name, status, resolution, fps, language
├── script/
│   ├── script.json         Script document
│   └── history/<ts>.json   snapshots before AI overwrites / restores (max 50)
├── storyboard/
│   ├── storyboard.json     Storyboard document
│   └── history/<ts>.json
├── assets/{characters,environments,props,audio}/
├── scenes/                 (Phase 2) per-scene 3D configuration
├── composition/            (Phase 4) Remotion timeline
├── renders/                (Phase 4) output; excluded when duplicating
└── logs/                   excluded when duplicating
```

Documents are written atomically (temp file + rename) under a per-project
write lock, and validated with the shared zod schemas on every read and write.
Copying the folder to another machine and using *Open folder* restores the
project completely.

### Domain models (`src/shared/domain.ts`)

* `ProjectManifest` — identity, status (active/archived), `ProjectSettings`
  (aspect ratio, width, height, fps, language).
* `Script` — title, logline, genre, language, tone, target duration, synopsis,
  `Character[]` (stable snake_case ids), `ScriptSection[]` (heading,
  description, `DialogueLine[]`, estimated duration).
* `Storyboard` — ordered `Scene[]`. A scene has id, title, summary,
  `sourceSectionId`, duration, environment, character ids, actions, camera
  (angle + movement enums), lighting (preset enum), dialogue, sound cues and
  required assets.

The same schemas validate user edits (client and server), stored files and AI
output.

## 5. AI gateway

```
task code ── runStructured({ task, system, prompt, schema, check })
               │
               ├─ resolve task assignment ─► provider + model (no silent fallback)
               ├─ key from OS credential store
               ├─ adapter.complete()      ─► openai | anthropic | gemini
               │     retry policy: 429/408/409/5xx/network/timeout,
               │     exponential backoff, honours Retry-After, max N retries
               ├─ truncation check        ─► clear error, no repair attempt
               ├─ extract JSON            ─► tolerant of fences/prose
               ├─ zod schema + semantic checks (cross references)
               ├─ one repair turn with the exact validation problems
               └─ record request (tokens, attempts, duration, error)
```

* **Protocols:** OpenAI chat completions, Anthropic messages, Gemini
  generateContent. Any compatible endpoint works (Ollama, LM Studio, vLLM,
  OpenRouter, …). New protocols implement `ProviderAdapter` and register via
  `registerAdapter`.
* **No hardcoded models.** Models are discovered from the provider
  (`/models`, no tokens used) or added manually, with editable metadata
  (context window, max output, JSON mode).
* **Task routing.** Script Writer, Storyboard Planner, Scene Director, Asset
  Assistant, Animation Planner and QA Assistant each have their own
  assignment.
* **Token economy.** Prompts render project data as compact screenplay text,
  not JSON. Targeted regeneration sends only what the task needs (a section
  rewrite sends metadata, cast list, outline headings, the previous section
  and the next section's heading). Storyboards are generated in batches of 6
  sections, each batch carrying only the previous scene summary for
  continuity. Requests are cancelled server-side when the user cancels.
* **Output contract.** The JSON Schema derived from the zod schema
  (`io: "input"`, so defaulted fields are optional) is appended to the system
  prompt; providers with native JSON mode get it enabled per model.

## 6. 3D, composition and rendering (planned)

* **Scene engine (Phase 2).** Three.js interprets a `SceneConfig` produced
  from storyboard scenes: placements, camera rig driven by the angle/movement
  enums, lighting rigs from presets, and a timeline of animation primitives
  (walk-to, turn, look-at, gesture, camera move). AI (Scene Director /
  Animation Planner) outputs validated `SceneConfig` data, never code.
  Animation is a pure function of time so it can be evaluated at any frame.
* **Asset production (Phase 3).** Blender runs headless
  (`blender --background --python <script> -- <json args>`) as a child
  process: GLB import/export, normalisation, previews. Roblox Studio is an
  optional source; only user-exported meshes are imported and the UI states
  what does not transfer.
* **Composition (Phase 4).** A Remotion composition renders the Three.js scene
  per frame (`useCurrentFrame` → engine time), overlays subtitles generated
  from dialogue, and mixes voice-over, music and SFX tracks.
* **Rendering (Phase 4).** A render worker process (Node, using
  `@remotion/renderer`) consumes a persistent queue (SQLite), reports progress
  over the server, writes MP4 to `<project>/renders/`, logs to
  `<project>/logs/`, and supports cancel/retry and presets. It never calls an
  AI API.

## 7. UI structure

* Compact icon sidebar: Projects, Production, Assets, Render Queue, Settings.
* **Production** has two modes sharing a toolbar (save status, History):
  * *Script* — outline (overview, synopsis, cast, sections) │ structured
    editor │ Script Writer panel.
  * *Storyboard* — scene list │ storyboard grid │ scene properties, with a
    duration timeline strip below.
* Resizable panels persist their layout. Edits autosave (debounced) after
  client-side schema validation; AI actions flush pending edits first.
* Storyboard frames are deterministic shot diagrams drawn from scene data
  (framing from the camera angle, figures from the cast, luminance from the
  lighting preset, movement overlays). They will be complemented by Three.js
  viewport captures in Phase 2.
