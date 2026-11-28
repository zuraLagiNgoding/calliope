// Versioned project documents (script, storyboard). Every overwrite that did
// not come from the user's own editor (AI generation, restore) snapshots the
// previous version into <doc>/history so nothing generated is ever lost.
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { exists, readJsonFile, writeJsonAtomic } from "./fsutil.ts";
import { HttpError, notFound } from "./http.ts";
import { projectDir } from "./projects.ts";
import { Script, Storyboard, emptyScript, emptyStoryboard, nowIso } from "../shared/domain.ts";
import type { HistoryEntry } from "../shared/api.ts";

const DOCS = {
  script: { dir: "script", file: "script.json", schema: Script, empty: () => emptyScript() },
  storyboard: { dir: "storyboard", file: "storyboard.json", schema: Storyboard, empty: () => emptyStoryboard() },
} as const;

export type DocKind = keyof typeof DOCS;
type DocOf<K extends DocKind> = K extends "script" ? Script : Storyboard;

const HISTORY_LIMIT = 50;

export function isDocKind(v: string): v is DocKind {
  return v in DOCS;
}

// Serializes writes per project so concurrent saves cannot interleave.
const locks = new Map<string, Promise<unknown>>();
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

export async function readDoc<K extends DocKind>(projectId: string, kind: K): Promise<DocOf<K>> {
  const d = DOCS[kind];
  const file = join(await projectDir(projectId), d.dir, d.file);
  if (!(await exists(file))) return d.empty() as DocOf<K>;
  return (await readJsonFile(file, d.schema)) as DocOf<K>;
}

export async function writeDoc<K extends DocKind>(
  projectId: string,
  kind: K,
  data: DocOf<K>,
  snapshotReason?: string,
): Promise<DocOf<K>> {
  const d = DOCS[kind];
  const dir = await projectDir(projectId);
  const parsed = d.schema.safeParse({ ...data, updatedAt: nowIso() });
  if (!parsed.success) throw new HttpError(400, `Invalid ${kind}`, parsed.error.issues);
  const file = join(dir, d.dir, d.file);
  if (snapshotReason && (await exists(file))) {
    const prev = await readJsonFile(file, d.schema);
    const id = `${Date.now()}`;
    await writeJsonAtomic(join(dir, d.dir, "history", `${id}.json`), { reason: snapshotReason, savedAt: nowIso(), data: prev });
    await pruneHistory(join(dir, d.dir, "history"));
  }
  await writeJsonAtomic(file, parsed.data);
  return parsed.data as DocOf<K>;
}

/** Read-modify-write under the project lock. */
export function updateDoc<K extends DocKind>(
  projectId: string,
  kind: K,
  fn: (doc: DocOf<K>) => DocOf<K> | Promise<DocOf<K>>,
  snapshotReason?: string,
): Promise<DocOf<K>> {
  return withLock(projectId, async () => writeDoc(projectId, kind, await fn(await readDoc(projectId, kind)), snapshotReason));
}

async function pruneHistory(dir: string) {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  for (const f of files.slice(0, Math.max(0, files.length - HISTORY_LIMIT))) await rm(join(dir, f));
}

export async function listHistory(projectId: string, kind: DocKind): Promise<HistoryEntry[]> {
  const dir = join(await projectDir(projectId), DOCS[kind].dir, "history");
  if (!(await exists(dir))) return [];
  const files = (await readdir(dir)).filter((f) => /^\d+\.json$/.test(f)).sort().reverse();
  return Promise.all(
    files.map(async (f) => {
      const full = join(dir, f);
      const [s, content] = await Promise.all([stat(full), Bun.file(full).json() as Promise<{ reason?: string }>]);
      const id = f.replace(/\.json$/, "");
      return { id, createdAt: new Date(Number(id)).toISOString(), reason: content.reason ?? "", size: s.size };
    }),
  );
}

export async function restoreHistory<K extends DocKind>(projectId: string, kind: K, historyId: string): Promise<DocOf<K>> {
  if (!/^\d+$/.test(historyId)) throw notFound("History entry");
  const d = DOCS[kind];
  const file = join(await projectDir(projectId), d.dir, "history", `${historyId}.json`);
  if (!(await exists(file))) throw notFound("History entry");
  const entry = (await Bun.file(file).json()) as { data: unknown };
  const parsed = d.schema.safeParse(entry.data);
  if (!parsed.success) throw new HttpError(422, "History entry is not valid for the current schema");
  return withLock(projectId, () => writeDoc(projectId, kind, parsed.data as DocOf<K>, `Before restoring version ${historyId}`));
}
