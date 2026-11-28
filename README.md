# Calliope

**From Story to Screen.**

Calliope is a local-first, AI-assisted 3D storytelling and video production
studio. AI handles the creative planning (scripts, storyboards, and, in later
phases, scene direction and animation planning) and returns structured,
validated production data. Your own machine handles everything else: project
storage, 3D assets, scene assembly, composition, and rendering.

It is not a cloud video generator or an API wrapper. Rendering never leaves
your computer, and AI is called only when you ask for it.

> **Status: Phase 1 (Foundation) is complete.** Projects, AI providers, model
> routing, the script editor, script generation and storyboard generation all
> work. The 3D viewport, Blender automation, Remotion composition and local
> rendering are planned and **not implemented yet**. See
> [Development status](#development-status).

---

## Vision

A production tool for small teams and solo creators who want to go from an
idea to a finished 3D animated video:

1. **Script.** Write by hand, or generate from a premise, then rewrite single
   sections.
2. **Storyboard.** Break the script into shots with camera, lighting, cast,
   dialogue, sound, and asset requirements.
3. **Assets.** Produce models in Blender, or import them from Roblox Studio
   exports, into one asset library (GLB/GLTF).
4. **Stage.** Assemble and animate scenes in a Three.js engine from reusable
   primitives.
5. **Compose.** Add voice, subtitles, music, and transitions in Remotion.
6. **Render.** Encode MP4 locally with FFmpeg.

## Features

### Implemented (Phase 1)

- **Project manager.** Create, open, edit settings (aspect ratio,
  resolution, fps, language), duplicate, archive or unarchive, open an
  existing project folder, reveal it in the file manager, and remove it from
  the list. Each project is a self-contained, portable folder.
- **Script Studio.** A structured editor for overview, synopsis, cast and
  sections, with dialogue lines, directions and per-section durations
  (estimated automatically from dialogue when left empty). Edits autosave
  after they pass client-side validation.
- **AI script generation.** Generate a full script from a premise, genre,
  tone, language, target duration and character notes. You can then rewrite
  only the synopsis, only the cast, or only one section, with an optional
  direction.
- **Storyboard and scene planner.** Generate scenes from the script, processed
  in batches for long scripts. You can also add, edit, reorder, duplicate,
  delete, or regenerate a single scene. Every scene property is editable, and
  you can copy a scene's dialogue from its source section. The storyboard
  shows a grid of shot diagrams, a compact scene list, and a duration
  timeline.
- **Version history.** Every AI overwrite and every restore first takes a
  snapshot. You can restore any snapshot from the History menu (the last 50
  are kept per document).
- **AI gateway.** Supports OpenAI-, Anthropic- and Gemini-compatible
  protocols, including any compatible endpoint (local servers such as Ollama
  or LM Studio). It provides:
  - Per-task model assignment.
  - Model discovery and connection tests (no tokens used).
  - Model capability metadata.
  - Retries with backoff.
  - Schema validation with one targeted repair turn.
  - Detection of truncated output.
  - Cancellation.
  - Token usage tracking and request history.
- **Secure key storage.** API keys are kept in the OS credential store
  (Windows Credential Manager, macOS Keychain, or libsecret). They are never
  written to disk by Calliope and never sent back to the UI.
- **Asset library (basic).** Import files into a project's typed asset
  folders, list them, and compare them against the assets required by the
  storyboard.
- **Local tool detection.** Finds Blender, FFmpeg and Roblox Studio, reports
  their versions, and accepts path overrides.
- **UI.** Dark and light themes, resizable panels whose layout is remembered,
  and a compact, monochrome interface.

### Planned

- Three.js viewport, GLB import, scene configuration, character placement,
  camera rigs, and animation primitives (Phase 2).
- Blender automation via headless Python, plus Roblox Studio import workflow
  (Phase 3).
- Remotion composition with audio, automatic subtitles, timeline, transitions,
  and intro/outro (Phase 4).
- Local render queue with progress, cancel/retry, presets, logs, and MP4
  export (Phase 4).
- AI orchestration: Scene Director, Animation Planner, Asset Assistant, QA
  Assistant, and batch production (Phase 5).
- Tauri desktop shell (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#3-desktop-shell-evaluation)).

## Technology stack

| Area | Choice |
| --- | --- |
| Runtime / package manager | Bun 1.3 |
| Server | Bun HTTP server (`Bun.serve`), localhost only |
| Database | SQLite (`bun:sqlite`) |
| Secrets | OS credential store via `Bun.secrets` |
| Validation | zod 4 (shared by UI, server and AI output) |
| Frontend | React 19 + TypeScript 7 (strict) |
| Build | Vite 8 |
| Styling | Tailwind CSS 4, shadcn/ui-style components on Radix primitives |
| State | Jotai (UI state), TanStack Query (server state) |
| Layout | react-resizable-panels |
| Icons | lucide-react |
| Planned | Three.js, Remotion and `@remotion/renderer`, FFmpeg, Blender Python API, Tauri |

## Architecture overview

```
React UI ──HTTP (127.0.0.1)──► Calliope server (Bun)
                                 ├─ project folders (JSON documents, assets, renders)
                                 ├─ SQLite (registry, providers, task routing, AI history)
                                 ├─ OS credential store (API keys)
                                 ├─ AI gateway ──► OpenAI / Anthropic / Gemini-compatible APIs
                                 └─ local tools (Blender, FFmpeg; worker processes in later phases)
```

- `src/shared`: the domain schemas (project, script, storyboard, AI config).
  This is the single source of truth.
- `src/server`: filesystem, database, AI gateway, and tool integrations. The
  UI never touches these directly.
- `src/web`: the UI. It talks only to the local HTTP API.

The full design is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). It covers
the process model, the local-server security model, the desktop shell
evaluation, the data layout, the AI gateway design, and the planned 3D and
rendering pipeline.

## Production workflow (today)

1. **Settings → AI Providers.** Add a provider (name, protocol, base URL,
   API key), click *Fetch from provider*, and use *Test connection*.
2. **Settings → AI Models.** Assign a model to *Script Writer* and
   *Storyboard Planner*.
3. **Projects → New project.** Choose the format (aspect ratio, resolution,
   fps, language).
4. **Production → Script.** Write the script, or generate it from a premise.
   Select the synopsis, the cast, or a section to rewrite just that part.
5. **Production → Storyboard.** Click *Generate from script*, then refine
   scenes by hand or regenerate them one at a time.
6. **Assets.** Import model, texture and audio files, and see which storyboard
   requirements are still missing.

All editing works offline and without any AI provider configured.

## Project structure

```
calliope/
├── PROMPT.md              product specification
├── README.md
├── PROGRESS.md            development tracking (status, tasks, decisions)
├── docs/ARCHITECTURE.md   architecture and design decisions
├── scripts/dev.ts         runs server (watch) + Vite together
├── src/
│   ├── shared/            domain.ts, ai.ts, api.ts (zod schemas + types)
│   ├── server/
│   │   ├── index.ts       HTTP entry, host/CSRF guards, static UI
│   │   ├── routes.ts      API routes
│   │   ├── projects.ts    project folders + registry
│   │   ├── documents.ts   script/storyboard persistence, history, write locks
│   │   ├── assets.ts      asset import/listing
│   │   ├── tools.ts       Blender / FFmpeg / Roblox Studio detection
│   │   ├── db.ts env.ts http.ts fsutil.ts settings.ts
│   │   └── ai/            gateway, protocol adapters, secrets, store, prompts/tasks
│   └── web/
│       ├── app.tsx        shell + sidebar
│       ├── ui/            shadcn-style primitives
│       ├── lib/           API client, queries, autosave draft hook
│       └── features/      projects, production, assets, render, settings
└── tests/                 bun test suites (domain, gateway, production pipeline)
```

## Installation

Requirements:

- [Bun](https://bun.sh) 1.3 or newer.
- Windows 10/11, macOS, or Linux. On Linux, `libsecret` is required for API key
  storage.
- Optional now, required in later phases: FFmpeg on `PATH` and Blender 4.x.

```bash
git clone <repo> calliope
cd calliope
bun install
```

## Running

```bash
bun run dev        # server on 127.0.0.1:4317 (watch) + UI on http://localhost:5173
```

Production-style (one process, serves the built UI):

```bash
bun run build
bun run start      # open http://127.0.0.1:4317
```

## Environment configuration

Copy `.env.example` to `.env` if you need to override defaults:

| Variable | Default | Purpose |
| --- | --- | --- |
| `CALLIOPE_PORT` | `4317` | Local server port (always bound to 127.0.0.1). |
| `CALLIOPE_DATA_DIR` | `%APPDATA%\Calliope`, `~/Library/Application Support/Calliope`, `~/.config/calliope` | App database location. |
| `CALLIOPE_DB` | `<data dir>/calliope.db` | Explicit database file (used by tests). |
| `CALLIOPE_SECRET_SERVICE` | `calliope` | Credential-store namespace (tests use a separate one). |

New projects are created under `~/Calliope/Projects` by default. You can change
this in **Settings → General**.

## AI provider configuration

Calliope ships with **no** built-in providers or model names.

| Protocol | Example base URL | Endpoint used |
| --- | --- | --- |
| OpenAI-compatible | `https://api.openai.com/v1`, `http://localhost:11434/v1` (Ollama), `http://localhost:1234/v1` (LM Studio) | `{base}/chat/completions` |
| Anthropic-compatible | `https://api.anthropic.com/v1` | `{base}/messages` |
| Gemini-compatible | `https://generativelanguage.googleapis.com/v1beta` | `{base}/models/{model}:generateContent` |

- **Models.** Fetch the model list from the provider, or add model ids by
  hand. Mark the models that support native JSON mode.
- **Per-task assignment.** Under **AI Models**, choose the provider, model,
  temperature (blank uses the provider default) and max output tokens for
  each task. A task with no assignment is disabled; Calliope never falls back
  to another model silently.
- **Request policy.** Each provider has its own timeout and retry count. For
  newer OpenAI models, set *Token limit parameter* to `max_completion_tokens`.
- **Usage.** **AI Usage** shows token totals per task and the request history,
  including errors and retry counts.

What is sent to providers: the minimum text context each task needs. Assets,
renders and frames are never sent.

## Local rendering requirements

Rendering is not implemented yet (Phase 4). When it lands, it will run
entirely on your machine and need:

- **FFmpeg**, detected on `PATH` or set in **Settings → Local Tools**.
- **A Chromium build** for the Remotion renderer, downloaded by
  `@remotion/renderer` on first use.
- **Blender 4.x** for asset automation (Phase 3), detected automatically or
  set by path.

**Settings → Local Tools** already shows what is detected on your machine.

## Development commands

| Command | Description |
| --- | --- |
| `bun run dev` | Server (watch mode) and Vite dev server |
| `bun run dev:server` / `bun run dev:web` | Run either half alone |
| `bun run build` | Build the UI into `dist/web` |
| `bun run start` | Run the server and serve the built UI |
| `bun run typecheck` | Strict TypeScript check of everything |
| `bun test` | Run all test suites |

The tests run against an isolated temporary data directory, database and
credential namespace. AI provider behaviour is tested against local protocol
stubs covering request formats, retries, the repair turn, truncation,
batching and selective context.

## Development status

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Foundation | Shell, projects, AI providers, model routing, script editor and generation, storyboard generation | **Done** |
| 2. 3D Production | Three.js viewport, GLB import, scene config, placement, camera, animation primitives | Not started |
| 3. Asset Integrations | Blender automation, asset library, Roblox Studio import | Detection only |
| 4. Video Composition | Remotion, audio, subtitles, timeline, local render queue | Not started (FFmpeg detection only) |
| 5. AI Orchestration | Scene Director, Animation Planner, Asset Assistant, QA, batch production | Task routing slots exist |

Detailed task tracking, known issues and decisions are in
[PROGRESS.md](PROGRESS.md).

## Roadmap

1. **Phase 2.** Define `SceneConfig` (in the shared schema), add a Three.js
   viewport inside Production, GLB loading from the project assets,
   camera rigs mapped from the angle and movement enums, lighting rigs mapped
   from presets, deterministic time-based animation primitives, and viewport
   captures as storyboard thumbnails.
2. **Phase 3.** A Blender worker (`blender --background --python`) for GLB
   import/export and normalization, an asset metadata index, and a documented
   Roblox Studio export workflow.
3. **Phase 4.** A Remotion composition that renders the engine per frame,
   subtitles from dialogue, audio tracks, and a render worker with a
   persistent queue.
4. **Phase 5.** Scene Director and Animation Planner producing `SceneConfig`,
   automatic asset assignment, scene QA, and batch production.
5. **Packaging.** A Tauri shell with the server as a compiled sidecar.
