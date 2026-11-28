import { mkdir, readFile, rename, writeFile, stat } from "node:fs/promises";
import { dirname } from "node:path";
import type { z } from "zod";
import { HttpError, formatZodError } from "./http.ts";

/** Write via temp file + rename so a crash never leaves a half-written document. */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await rename(tmp, file);
}

export async function readJsonFile<T extends z.ZodType>(file: string, schema: T): Promise<z.infer<T>> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new HttpError(404, `File not found: ${file}`);
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(422, `Corrupt JSON in ${file}`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) throw new HttpError(422, `Invalid data in ${file}: ${formatZodError(result.error)}`);
  return result.data;
}

export async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}
