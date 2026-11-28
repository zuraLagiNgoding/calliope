import { db } from "./db.ts";
import { env } from "./env.ts";
import { AppSettings } from "../shared/api.ts";

export function getSettings(): AppSettings {
  const rows = db.query("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const map = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]));
  return AppSettings.parse({ projectsRoot: env.defaultProjectsRoot, ...map });
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const next = AppSettings.parse({ ...getSettings(), ...patch });
  const stmt = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  );
  db.transaction(() => {
    for (const [k, v] of Object.entries(next)) stmt.run(k, JSON.stringify(v));
  })();
  return next;
}
