import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";

function defaultDataDir(): string {
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Calliope");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "Calliope");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "calliope");
}

export const env = {
  port: Number(process.env.CALLIOPE_PORT ?? 4317),
  dataDir: process.env.CALLIOPE_DATA_DIR ?? defaultDataDir(),
  defaultProjectsRoot: join(homedir(), "Calliope", "Projects"),
  /** Secret-store service name; overridable so tests never touch real keys. */
  secretService: process.env.CALLIOPE_SECRET_SERVICE ?? "calliope",
};

mkdirSync(env.dataDir, { recursive: true });
