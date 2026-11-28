// Detection of local production tools. Detection is real (filesystem + version
// probes); nothing here assumes a tool exists.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { exists } from "./fsutil.ts";
import { getSettings } from "./settings.ts";
import type { ToolStatus } from "../shared/api.ts";

async function run(cmd: string[], timeoutMs = 15000): Promise<string | null> {
  try {
    const proc = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const timer = setTimeout(() => proc.kill(), timeoutMs);
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    clearTimeout(timer);
    await proc.exited;
    return proc.exitCode === 0 ? out || err : null;
  } catch {
    return null;
  }
}

async function firstExisting(paths: string[]): Promise<string | null> {
  for (const p of paths) if (await exists(p)) return p;
  return null;
}

async function globDirs(root: string, match: RegExp): Promise<string[]> {
  try {
    return (await readdir(root)).filter((d) => match.test(d)).sort().reverse().map((d) => join(root, d));
  } catch {
    return [];
  }
}

export async function findBlender(): Promise<string | null> {
  const configured = getSettings().blenderPath;
  if (configured) return (await exists(configured)) ? configured : null;
  const onPath = Bun.which("blender");
  if (onPath) return onPath;
  if (process.platform === "win32") {
    const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean) as string[];
    const candidates: string[] = [];
    for (const r of roots) {
      for (const d of await globDirs(join(r, "Blender Foundation"), /^Blender/i)) candidates.push(join(d, "blender.exe"));
    }
    const steam = join(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", "Steam", "steamapps", "common", "Blender", "blender.exe");
    candidates.push(steam);
    return firstExisting(candidates);
  }
  if (process.platform === "darwin") return firstExisting(["/Applications/Blender.app/Contents/MacOS/Blender"]);
  return firstExisting(["/usr/bin/blender", "/usr/local/bin/blender", "/snap/bin/blender"]);
}

export async function findFfmpeg(): Promise<string | null> {
  const configured = getSettings().ffmpegPath;
  if (configured) return (await exists(configured)) ? configured : null;
  return Bun.which("ffmpeg");
}

async function findRobloxStudio(): Promise<string | null> {
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    if (!local) return null;
    const candidates: string[] = [];
    for (const d of await globDirs(join(local, "Roblox", "Versions"), /^version-/)) candidates.push(join(d, "RobloxStudioBeta.exe"));
    return firstExisting(candidates);
  }
  if (process.platform === "darwin") return firstExisting(["/Applications/RobloxStudio.app"]);
  return null;
}

let cache: { at: number; value: ToolStatus[] } | null = null;

export async function detectTools(force = false): Promise<ToolStatus[]> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.value;
  const [blender, ffmpeg, roblox] = await Promise.all([findBlender(), findFfmpeg(), findRobloxStudio()]);
  const [bv, fv] = await Promise.all([
    blender ? run([blender, "--background", "--factory-startup", "--version"], 30000) : null,
    ffmpeg ? run([ffmpeg, "-hide_banner", "-version"]) : null,
  ]);
  const value: ToolStatus[] = [
    {
      id: "blender",
      label: "Blender",
      found: !!blender,
      path: blender,
      version: bv?.match(/Blender\s+([\d.]+)/)?.[1] ?? null,
      note: blender
        ? "Used headless (--background) through Python scripts for asset processing."
        : "Not found. Install Blender 4.x or set its path below. Required for Blender asset automation (Phase 3).",
    },
    {
      id: "ffmpeg",
      label: "FFmpeg",
      found: !!ffmpeg,
      path: ffmpeg,
      version: fv?.match(/ffmpeg version (\S+)/)?.[1] ?? null,
      note: ffmpeg ? "Used for local audio/video encoding." : "Not found on PATH. Required for local rendering (Phase 4).",
    },
    {
      id: "roblox_studio",
      label: "Roblox Studio",
      found: !!roblox,
      path: roblox,
      version: roblox?.match(/version-([0-9a-f]+)/)?.[1] ?? null,
      note:
        "Optional external tool. Only meshes exported by the user (FBX/OBJ via Studio's Export Selection) can be imported; " +
        "Roblox scripts, physics, terrain and packages do not transfer to Three.js.",
    },
  ];
  cache = { at: Date.now(), value };
  return value;
}
