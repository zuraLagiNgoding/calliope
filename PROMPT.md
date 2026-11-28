# Build a Local-First AI 3D Storytelling & Video Production Studio

Act as a senior software architect, full-stack engineer, 3D graphics engineer, and product designer.

Your task is to design and develop a professional desktop-first application for AI-assisted 3D storytelling and video production.

This is NOT a generic AI video generator or an API wrapper.

The application should provide an integrated production workflow where AI handles creative intelligence and planning, while the user's local machine handles 3D assets, animation, composition, and video rendering.

## 1. Core Product Concept

The application must support this production workflow:

1. Script creation (manual input or AI generation).
2. Storyboard and scene breakdown.
3. 3D asset production using Blender or Roblox Studio (optional backends).
4. 3D scene assembly and animation using Three.js.
5. Video composition using Remotion.
6. Local video rendering and export.

AI should generate structured instructions and production data, not continuously generate raw code or render videos through expensive external AI services.

The entire production pipeline should be modular and extensible.

## 2. Local-First Architecture

IMPORTANT:

- All video rendering must happen locally on the user's computer.
- Do not use cloud rendering services.
- Do not upload project assets or video footage to external services by default.
- External AI APIs are only used when a specific AI task requires them.
- Never send rendering frames, video footage, or large 3D assets to AI APIs unless explicitly requested.
- Keep API token consumption as low as reasonably possible.
- Support offline project editing and local rendering when AI services are unavailable.

Use a background worker architecture for heavy operations so the UI remains responsive.

## 3. Technology Stack

Use the following technologies where appropriate:

- Frontend: React + TypeScript
- Styling: Tailwind CSS + shadcn/ui
- State management: Jotai
- Data fetching: TanStack Query
- Runtime/package manager: Bun
- Backend: Node.js or Bun
- 3D engine: Three.js
- 3D asset production: Blender Python API
- Optional asset source: Roblox Studio
- Video composition: Remotion
- Video rendering: Remotion Renderer + FFmpeg
- Primary asset exchange format: GLB/GLTF
- Local database: SQLite

Keep integrations behind well-defined adapters so individual engines can be replaced without rewriting the entire application.

Before choosing a desktop shell, evaluate Tauri or an equivalent solution that can reliably support local processes, filesystem access, and rendering workers.

## 4. Application Modules

### A. Project Manager

Users should be able to:

- Create and open projects.
- Organize scripts, scenes, assets, and renders.
- Save project configurations.
- Resume previous production sessions.
- Manage project-level settings.
- Duplicate and archive projects.

Each project must be self-contained and portable.

### B. Script Studio

Provide two ways to create scripts:

1. Manual script editor.
2. AI-powered script generation.

AI-generated scripts should support:

- Story title.
- Genre.
- Narrative.
- Characters.
- Dialogue.
- Scene descriptions.
- Estimated duration.
- Language and tone.

Users must be able to edit and regenerate individual sections without regenerating the entire script.

### C. Storyboard & Scene Planner

Convert scripts into structured scenes and shots.

Each scene should contain:

- Scene ID.
- Duration.
- Environment.
- Characters.
- Character actions.
- Camera angle.
- Camera movement.
- Lighting.
- Dialogue.
- Sound requirements.
- Required 3D assets.

Allow users to edit, reorder, duplicate, and regenerate individual scenes.

Provide a visual storyboard with scene thumbnails and a compact scene list.

### D. 3D Asset Manager

Support multiple asset production sources.

**Blender integration:**
- Detect local Blender installation.
- Execute Blender automation through Python scripts.
- Import and export GLB/GLTF.
- Manage models, materials, textures, rigs, and animations.
- Support background processing.

**Roblox Studio integration:**
- Treat Roblox Studio as an optional external production tool.
- Detect installation where possible.
- Support compatible asset imports and exports.
- Do not assume every Roblox asset or scene can be transferred directly into Three.js.
- Clearly communicate compatibility limitations.

Provide a unified asset library regardless of source.

### E. Three.js Scene & Animation Engine

This is the primary 3D scene execution engine.

Features:

- Real-time 3D viewport.
- Import GLB/GLTF assets.
- Character placement and positioning.
- Environment and lighting controls.
- Camera positioning and movement.
- Character animation.
- Scene transitions.
- Animation timeline.
- Preview and playback.

Create reusable animation primitives instead of asking AI to write arbitrary Three.js code for every scene.

AI should generate validated scene configuration data that the engine interprets.

Users must be able to manually adjust generated results.

### F. Remotion Video Composition

Use Remotion for final video composition.

Support:

- Three.js scene integration.
- Voice-over.
- Dialogue audio.
- Automatic subtitle generation from scripts.
- Background music.
- Sound effects.
- Transitions.
- Intro and outro.
- Timeline-based editing.
- Aspect ratio configuration.
- Resolution and FPS settings.

Ensure animation timing is deterministic and synchronized with Remotion's frame timeline.

### G. Local Render Manager

All final rendering happens locally.

Features:

- Render queue.
- Render progress.
- Cancel and retry.
- Render presets.
- Output directory selection.
- Resolution and FPS configuration.
- Render logs and error reporting.
- Export to MP4.

Rendering must not require AI API calls.

Use background workers and avoid blocking the application interface.

## 5. AI Provider Architecture

Build a centralized AI Gateway.

Support configurable providers and API-compatible protocols.

Initial provider architecture should support:

- OpenAI-compatible APIs.
- Anthropic-compatible APIs.
- Google Gemini-compatible APIs.
- Custom provider adapters.

Provider configuration:

- Provider name.
- Base URL.
- API key.
- API protocol.
- Available models.
- Default model.
- Connection testing.

Allow different models to be assigned to different AI tasks.

AI task categories:

- Script Writer.
- Storyboard Planner.
- Scene Director.
- Asset Assistant.
- Animation Planner.
- QA Assistant.

Do not hardcode specific providers or model names.

Use configurable model assignments.

Additional requirements:

- Secure API key storage.
- Model capability metadata.
- Token usage tracking.
- Request history.
- Error handling.
- Retry policies.
- Context management.
- Structured JSON output validation.

Do not send unnecessary project context to AI models. Use selective context and targeted regeneration to reduce token consumption.

## 6. Unified Data Architecture

Create a consistent project schema.

Suggested structure:

project/
├── project.json
├── script/
├── storyboard/
├── assets/
│   ├── characters/
│   ├── environments/
│   ├── props/
│   └── audio/
├── scenes/
├── composition/
├── renders/
└── logs/

Keep scene definitions, asset references, animation instructions, and composition timelines structured and versionable.

Use schema validation for all AI-generated production data.

Avoid tightly coupling frontend components to individual rendering engines.

## 7. UI/UX Design Direction

The interface must be SIMPLE, COMPACT, PROFESSIONAL, and FUNCTIONAL.

The design must not look AI-generated.

Design references:
- Professional desktop creative software.
- Modern developer tools.
- Minimal productivity applications.
- Compact editing workspaces.

Visual requirements:

- Neutral monochrome color palette.
- Primarily dark theme, with light theme support.
- Restrained accent color used only for meaningful interactions.
- Compact spacing and carefully controlled typography.
- Small, consistent iconography using Lucide or native vector icons.
- Clear visual hierarchy.
- Subtle borders and separators.
- Minimal corner radii.
- No unnecessary cards.
- No excessive rounded containers.
- No colorful gradients.
- No glassmorphism.
- No glowing elements.
- No decorative illustrations.
- No emoji icons.
- No oversized headings.
- No excessive empty space.
- No unnecessary dashboard widgets.

The interface should prioritize information density without feeling cluttered.

Use resizable panels where appropriate.

### Main Navigation

Use a compact sidebar with:

- Projects
- Production
- Assets
- Render Queue
- Settings

### Production Workspace

The main workspace should prioritize:

- Script and storyboard navigation.
- Scene list.
- Central 3D viewport.
- Scene properties.
- Timeline and animation controls.

Use contextual panels rather than opening unnecessary modal dialogs.

Make the interface feel like a real production tool, not a marketing landing page.

## 8. Engineering Requirements

- Maintain clean and modular architecture.
- Use TypeScript strictly.
- Avoid unnecessary abstractions.
- Avoid deeply nested folder structures.
- Separate UI, domain logic, integrations, and workers.
- Implement robust error handling.
- Implement project persistence.
- Avoid fake functionality and placeholder interactions.
- Do not simulate successful API requests or rendering.
- Do not hardcode mock production results into functional workflows.
- Use real engine integrations.
- Add useful loading, empty, error, and success states.
- Keep expensive operations outside the UI thread.
- Document important architectural decisions.

## 9. Development Strategy

Build incrementally.

Phase 1: Foundation
- Application shell.
- Project management.
- AI provider management.
- Model routing.
- Script editor.
- Script generation.
- Storyboard generation.

Phase 2: 3D Production
- Three.js viewport.
- GLB asset importing.
- Scene configuration.
- Character placement.
- Camera controls.
- Reusable animation primitives.

Phase 3: Asset Integrations
- Blender automation.
- Asset library.
- Roblox Studio integration where feasible.

Phase 4: Video Composition
- Remotion integration.
- Audio.
- Subtitles.
- Timeline.
- Local rendering.

Phase 5: AI Orchestration
- Multi-scene generation.
- Automatic asset assignment.
- AI-assisted animation planning.
- Scene QA.
- Batch production.

Do not attempt to implement every module in one step.

Start by inspecting the existing repository and its conventions. Preserve existing working functionality if this is an existing project.

First deliver:
1. Proposed architecture.
2. Application folder structure.
3. Core domain models.
4. AI Gateway design.
5. Rendering architecture.
6. Initial UI layout.

After architecture approval, implement Phase 1 completely before moving forward.

The final product should feel like a serious, locally operated 3D storytelling and video production studio.