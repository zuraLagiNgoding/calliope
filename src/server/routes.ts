import { z } from "zod";
import { Router, badRequest, json, notFound, parseBody } from "./http.ts";
import * as projects from "./projects.ts";
import { isDocKind, listHistory, readDoc, restoreHistory, withLock, writeDoc } from "./documents.ts";
import { importAsset, listAssets } from "./assets.ts";
import { detectTools } from "./tools.ts";
import { getSettings, updateSettings } from "./settings.ts";
import * as store from "./ai/store.ts";
import { setApiKey, deleteApiKey } from "./ai/secrets.ts";
import { fetchModels, testConnection } from "./ai/provider-ops.ts";
import { generateScript, regenerateScriptPart } from "./ai/script-tasks.ts";
import { generateStoryboard, regenerateScene } from "./ai/storyboard-tasks.ts";
import {
  AppSettings,
  ArchiveProjectBody,
  CreateProjectBody,
  GenerateStoryboardBody,
  ImportProjectBody,
  RegenerateSceneBody,
  RegenerateScriptBody,
  ScriptBrief,
  UpdateProjectBody,
} from "../shared/api.ts";
import { AiTask, ProviderInput, TaskAssignmentInput } from "../shared/ai.ts";
import { Script, Storyboard } from "../shared/domain.ts";

export const router = new Router();

router.get("/api/health", () => json({ ok: true, name: "calliope", version: "0.1.0" }));

// ---------------------------------------------------------------- settings & tools

router.get("/api/settings", () => json(getSettings()));
router.put("/api/settings", async (req) => json(updateSettings(await parseBody(req, AppSettings.partial()))));
router.get("/api/tools", async (_req, _p, url) => json(await detectTools(url.searchParams.has("refresh"))));

// ---------------------------------------------------------------- projects

router.get("/api/projects", async () => json(await projects.listProjects()));
router.post("/api/projects", async (req) => json(await projects.createProject(await parseBody(req, CreateProjectBody)), 201));
router.post("/api/projects/import", async (req) => json(await projects.importProject((await parseBody(req, ImportProjectBody)).path)));
router.get("/api/projects/:id", async (_r, p) => json(await projects.getProject(p.id!)));
router.patch("/api/projects/:id", async (req, p) => json(await projects.updateProject(p.id!, await parseBody(req, UpdateProjectBody))));
router.delete("/api/projects/:id", (_r, p) => {
  projects.forgetProject(p.id!);
  return json({ ok: true });
});
router.post("/api/projects/:id/open", async (_r, p) => {
  projects.touchProject(p.id!);
  return json(await projects.getProject(p.id!));
});
router.post("/api/projects/:id/duplicate", async (_r, p) => json(await projects.duplicateProject(p.id!), 201));
router.post("/api/projects/:id/archive", async (req, p) =>
  json(await projects.setArchived(p.id!, (await parseBody(req, ArchiveProjectBody)).archived)),
);
router.post("/api/projects/:id/reveal", async (_r, p) => {
  const dir = await projects.projectDir(p.id!);
  const cmd = process.platform === "win32" ? ["explorer.exe", dir] : process.platform === "darwin" ? ["open", dir] : ["xdg-open", dir];
  Bun.spawn(cmd, { stdout: "ignore", stderr: "ignore" });
  return json({ ok: true });
});

// ---------------------------------------------------------------- documents

router.get("/api/projects/:id/script", async (_r, p) => json(await readDoc(p.id!, "script")));
router.put("/api/projects/:id/script", async (req, p) => {
  const body = await parseBody(req, Script);
  return json(await withLock(p.id!, () => writeDoc(p.id!, "script", body)));
});
router.get("/api/projects/:id/storyboard", async (_r, p) => json(await readDoc(p.id!, "storyboard")));
router.put("/api/projects/:id/storyboard", async (req, p) => {
  const body = await parseBody(req, Storyboard);
  return json(await withLock(p.id!, () => writeDoc(p.id!, "storyboard", body)));
});
router.get("/api/projects/:id/history/:doc", async (_r, p) => {
  if (!isDocKind(p.doc!)) throw notFound("Document");
  return json(await listHistory(p.id!, p.doc));
});
router.post("/api/projects/:id/history/:doc/:entry/restore", async (_r, p) => {
  if (!isDocKind(p.doc!)) throw notFound("Document");
  return json(await restoreHistory(p.id!, p.doc, p.entry!));
});

// ---------------------------------------------------------------- AI production tasks

router.post("/api/projects/:id/script/generate", async (req, p) =>
  json(await generateScript(p.id!, await parseBody(req, ScriptBrief), req.signal)),
);
router.post("/api/projects/:id/script/regenerate", async (req, p) =>
  json(await regenerateScriptPart(p.id!, await parseBody(req, RegenerateScriptBody), req.signal)),
);
router.post("/api/projects/:id/storyboard/generate", async (req, p) =>
  json(await generateStoryboard(p.id!, (await parseBody(req, GenerateStoryboardBody)).instruction, req.signal)),
);
router.post("/api/projects/:id/storyboard/scenes/:scene/regenerate", async (req, p) =>
  json(await regenerateScene(p.id!, p.scene!, (await parseBody(req, RegenerateSceneBody)).instruction, req.signal)),
);

// ---------------------------------------------------------------- assets

router.get("/api/projects/:id/assets", async (_r, p) => json(await listAssets(p.id!)));
router.post("/api/projects/:id/assets", async (req, p) => {
  const form = await req.formData().catch(() => {
    throw badRequest("Expected multipart form data");
  });
  const file = form.get("file");
  const kind = form.get("kind");
  if (!(file instanceof File) || typeof kind !== "string") throw badRequest("Fields 'file' and 'kind' are required");
  return json(await importAsset(p.id!, kind, file), 201);
});

// ---------------------------------------------------------------- AI providers & routing

router.get("/api/providers", () => json(store.listProviders()));
router.post("/api/providers", async (req) => {
  const body = await parseBody(req, ProviderInput.extend({ apiKey: z.string().max(4000).optional() }));
  const { apiKey, ...input } = body;
  const created = store.createProvider(input);
  if (apiKey) {
    await setApiKey(created.id, apiKey);
    store.setHasKey(created.id, true);
  }
  return json(store.getProvider(created.id), 201);
});
router.put("/api/providers/:id", async (req, p) => json(store.updateProvider(p.id!, await parseBody(req, ProviderInput))));
router.delete("/api/providers/:id", async (_r, p) => {
  await store.deleteProvider(p.id!);
  return json({ ok: true });
});
router.put("/api/providers/:id/key", async (req, p) => {
  const { apiKey } = await parseBody(req, z.object({ apiKey: z.string().max(4000) }));
  store.getProvider(p.id!);
  if (apiKey.trim()) await setApiKey(p.id!, apiKey.trim());
  else await deleteApiKey(p.id!);
  store.setHasKey(p.id!, !!apiKey.trim());
  return json(store.getProvider(p.id!));
});
router.post("/api/providers/:id/test", async (_r, p) => json(await testConnection(p.id!)));
router.post("/api/providers/:id/models/fetch", async (_r, p) => json(await fetchModels(p.id!)));

router.get("/api/ai/assignments", () => json(store.listAssignments()));
router.put("/api/ai/assignments/:task", async (req, p) => {
  const task = AiTask.safeParse(p.task);
  if (!task.success) throw notFound("Task");
  const body = await parseBody(req, TaskAssignmentInput.nullable());
  store.setAssignment(task.data, body);
  return json(store.listAssignments());
});
router.get("/api/ai/requests", (_r, _p, url) => {
  const limit = Math.min(500, Number(url.searchParams.get("limit") ?? 100) || 100);
  return json(store.listRequests(limit, url.searchParams.get("projectId") ?? undefined));
});
router.get("/api/ai/usage", () => json(store.usageSummary()));
