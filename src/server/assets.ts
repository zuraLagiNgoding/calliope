// Project asset files on disk. Phase 1 covers listing and importing files into
// the project's asset folders; Blender/Roblox pipelines arrive in Phase 3.
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { exists } from "./fsutil.ts";
import { HttpError } from "./http.ts";
import { ASSET_DIRS, projectDir, within } from "./projects.ts";
import { ASSET_KINDS, AssetKind } from "../shared/domain.ts";
import type { AssetFile } from "../shared/api.ts";

export const ALLOWED_EXT: Record<AssetKind, string[]> = {
  character: [".glb", ".gltf", ".fbx", ".obj", ".blend", ".png", ".jpg", ".jpeg", ".webp"],
  environment: [".glb", ".gltf", ".fbx", ".obj", ".blend", ".hdr", ".exr", ".png", ".jpg", ".jpeg", ".webp"],
  prop: [".glb", ".gltf", ".fbx", ".obj", ".blend", ".png", ".jpg", ".jpeg", ".webp"],
  audio: [".wav", ".mp3", ".ogg", ".flac", ".m4a", ".aac"],
};

const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB

async function walk(root: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await walk(root, r)));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

export async function listAssets(projectId: string): Promise<AssetFile[]> {
  const dir = await projectDir(projectId);
  const out: AssetFile[] = [];
  for (const kind of ASSET_KINDS) {
    const kdir = join(dir, ASSET_DIRS[kind]);
    if (!(await exists(kdir))) continue;
    for (const rel of await walk(kdir)) {
      const s = await stat(join(kdir, rel));
      out.push({ kind, name: basename(rel), relPath: `${ASSET_DIRS[kind]}/${rel}`, size: s.size, modifiedAt: s.mtime.toISOString() });
    }
  }
  return out.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export async function importAsset(projectId: string, kindRaw: string, file: File): Promise<AssetFile> {
  const kind = AssetKind.safeParse(kindRaw);
  if (!kind.success) throw new HttpError(400, "Unknown asset kind");
  const ext = extname(file.name).toLowerCase();
  if (!ALLOWED_EXT[kind.data].includes(ext)) {
    throw new HttpError(400, `${ext || "This file type"} is not accepted for ${kind.data} assets (${ALLOWED_EXT[kind.data].join(", ")})`);
  }
  if (file.size > MAX_UPLOAD) throw new HttpError(413, "File exceeds 2 GB");
  const dir = await projectDir(projectId);
  const kdir = join(dir, ASSET_DIRS[kind.data]);
  await mkdir(kdir, { recursive: true });
  const safe = basename(file.name).replace(/[^\w.\- ]+/g, "_");
  const stem = safe.slice(0, safe.length - ext.length);
  let name = safe;
  for (let i = 2; await exists(join(kdir, name)); i++) name = `${stem}-${i}${ext}`;
  const target = within(dir, join(ASSET_DIRS[kind.data], name));
  await writeFile(target, new Uint8Array(await file.arrayBuffer()));
  const s = await stat(target);
  return { kind: kind.data, name, relPath: `${ASSET_DIRS[kind.data]}/${name}`, size: s.size, modifiedAt: s.mtime.toISOString() };
}
