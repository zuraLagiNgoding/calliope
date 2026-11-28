// Project folders are self-contained and portable: everything needed to resume
// production lives under the project directory. SQLite only remembers where
// projects are and when they were last opened.
import { cp, mkdir } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { db } from "./db.ts";
import { exists, readJsonFile, writeJsonAtomic } from "./fsutil.ts";
import { HttpError, notFound } from "./http.ts";
import { getSettings } from "./settings.ts";
import {
  ProjectManifest,
  ProjectSettings,
  SCHEMA_VERSION,
  emptyScript,
  emptyStoryboard,
  nowIso,
  type AssetKind,
  type ProjectInfo,
} from "../shared/domain.ts";

export const ASSET_DIRS: Record<AssetKind, string> = {
  character: "assets/characters",
  environment: "assets/environments",
  prop: "assets/props",
  audio: "assets/audio",
};

export const PROJECT_DIRS = ["script", "storyboard", ...Object.values(ASSET_DIRS), "scenes", "composition", "renders", "logs"];

export const MANIFEST = "project.json";

type Row = { id: string; path: string; last_opened_at: string | null };
export type MissingProject = { id: string; path: string; missing: true };

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "project"
  );
}

async function uniqueDir(root: string, name: string): Promise<string> {
  const base = slug(name);
  let dir = join(root, base);
  for (let i = 2; await exists(dir); i++) dir = join(root, `${base}-${i}`);
  return dir;
}

function readManifest(dir: string): Promise<ProjectManifest> {
  return readJsonFile(join(dir, MANIFEST), ProjectManifest);
}

function register(id: string, path: string) {
  db.query(
    `INSERT INTO projects (id, path, last_opened_at, added_at) VALUES (?, ?, NULL, ?)
     ON CONFLICT(id) DO UPDATE SET path = excluded.path`,
  ).run(id, path, nowIso());
}

function rowFor(id: string): Row {
  const row = db.query("SELECT id, path, last_opened_at FROM projects WHERE id = ?").get(id) as Row | null;
  if (!row) throw notFound("Project");
  return row;
}

export async function projectDir(id: string): Promise<string> {
  const row = rowFor(id);
  if (!(await exists(join(row.path, MANIFEST)))) throw new HttpError(410, `Project folder is missing: ${row.path}`);
  return row.path;
}

/** Resolves a path inside the project and refuses anything that escapes it. */
export function within(dir: string, rel: string): string {
  const full = resolve(dir, rel);
  if (full !== dir && !full.startsWith(dir + sep)) throw new HttpError(400, "Path escapes project folder");
  return full;
}

export async function listProjects(): Promise<(ProjectInfo | MissingProject)[]> {
  const rows = db.query("SELECT id, path, last_opened_at FROM projects").all() as Row[];
  const out = await Promise.all(
    rows.map(async (r): Promise<ProjectInfo | MissingProject> => {
      try {
        const m = await readManifest(r.path);
        return { ...m, path: r.path, lastOpenedAt: r.last_opened_at };
      } catch {
        return { id: r.id, path: r.path, missing: true };
      }
    }),
  );
  const key = (p: ProjectInfo | MissingProject) => ("missing" in p ? "" : (p.lastOpenedAt ?? p.updatedAt));
  return out.sort((a, b) => key(b).localeCompare(key(a)));
}

export async function getProject(id: string): Promise<ProjectInfo> {
  const dir = await projectDir(id);
  return { ...(await readManifest(dir)), path: dir, lastOpenedAt: rowFor(id).last_opened_at };
}

async function scaffold(dir: string) {
  for (const d of PROJECT_DIRS) await mkdir(join(dir, d), { recursive: true });
}

export async function createProject(input: {
  name: string;
  description: string;
  settings: Partial<ProjectSettings>;
}): Promise<ProjectInfo> {
  const root = getSettings().projectsRoot;
  await mkdir(root, { recursive: true });
  const dir = await uniqueDir(root, input.name);
  const now = nowIso();
  const manifest = ProjectManifest.parse({
    schemaVersion: SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name: input.name,
    description: input.description,
    status: "active",
    createdAt: now,
    updatedAt: now,
    settings: ProjectSettings.parse(input.settings),
  });
  await scaffold(dir);
  await writeJsonAtomic(join(dir, "script", "script.json"), emptyScript(manifest.settings.language));
  await writeJsonAtomic(join(dir, "storyboard", "storyboard.json"), emptyStoryboard());
  await writeJsonAtomic(join(dir, MANIFEST), manifest);
  register(manifest.id, dir);
  return { ...manifest, path: dir, lastOpenedAt: null };
}

export async function updateProject(
  id: string,
  patch: { name?: string | undefined; description?: string | undefined; settings?: Partial<ProjectSettings> | undefined },
): Promise<ProjectInfo> {
  const dir = await projectDir(id);
  const current = await readManifest(dir);
  const next = ProjectManifest.parse({
    ...current,
    ...(patch.name !== undefined && { name: patch.name }),
    ...(patch.description !== undefined && { description: patch.description }),
    settings: { ...current.settings, ...patch.settings },
    updatedAt: nowIso(),
  });
  await writeJsonAtomic(join(dir, MANIFEST), next);
  return { ...next, path: dir, lastOpenedAt: rowFor(id).last_opened_at };
}

export function touchProject(id: string): void {
  rowFor(id);
  db.query("UPDATE projects SET last_opened_at = ? WHERE id = ?").run(nowIso(), id);
}

export async function setArchived(id: string, archived: boolean): Promise<ProjectInfo> {
  const dir = await projectDir(id);
  const m = await readManifest(dir);
  const next: ProjectManifest = { ...m, status: archived ? "archived" : "active", updatedAt: nowIso() };
  await writeJsonAtomic(join(dir, MANIFEST), next);
  return { ...next, path: dir, lastOpenedAt: rowFor(id).last_opened_at };
}

export async function duplicateProject(id: string): Promise<ProjectInfo> {
  const src = await projectDir(id);
  const m = await readManifest(src);
  const name = `${m.name} (copy)`;
  const dir = await uniqueDir(resolve(src, ".."), name);
  // Renders and logs are machine output; a duplicate starts clean.
  await cp(src, dir, {
    recursive: true,
    filter: (p) => {
      const rel = p.slice(src.length).replace(/\\/g, "/");
      return !(rel.startsWith("/renders/") || rel.startsWith("/logs/"));
    },
  });
  await scaffold(dir);
  const now = nowIso();
  const copy: ProjectManifest = { ...m, id: crypto.randomUUID(), name, status: "active", createdAt: now, updatedAt: now };
  await writeJsonAtomic(join(dir, MANIFEST), copy);
  register(copy.id, dir);
  return { ...copy, path: dir, lastOpenedAt: null };
}

/** Registers an existing project folder (e.g. copied from another machine). */
export async function importProject(path: string): Promise<ProjectInfo> {
  const dir = resolve(path.trim().replace(/^"|"$/g, "").replace(/[\\/]project\.json$/i, ""));
  if (!(await exists(join(dir, MANIFEST)))) throw new HttpError(400, `No ${MANIFEST} found in ${dir}`);
  const m = await readManifest(dir);
  const existing = db.query("SELECT path FROM projects WHERE id = ?").get(m.id) as { path: string } | null;
  if (existing && resolve(existing.path) !== dir && (await exists(join(existing.path, MANIFEST)))) {
    throw new HttpError(409, `A project with the same id is already registered at ${existing.path}. Duplicate it instead.`);
  }
  await scaffold(dir);
  register(m.id, dir);
  return { ...m, path: dir, lastOpenedAt: rowFor(m.id).last_opened_at };
}

/** Removes the project from the registry only; files on disk are never deleted. */
export function forgetProject(id: string): void {
  rowFor(id);
  db.query("DELETE FROM projects WHERE id = ?").run(id);
}
