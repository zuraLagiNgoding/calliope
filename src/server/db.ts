// App-level SQLite database. Holds machine-local state only (project registry,
// AI provider config, task routing, request history). Project content lives in
// the project folder so projects stay portable.
import { Database } from "bun:sqlite";
import { join } from "node:path";
import { env } from "./env.ts";

const MIGRATIONS: string[] = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE projects (
     id TEXT PRIMARY KEY,
     path TEXT NOT NULL UNIQUE,
     last_opened_at TEXT,
     added_at TEXT NOT NULL
   );
   CREATE TABLE providers (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     protocol TEXT NOT NULL,
     base_url TEXT NOT NULL,
     models_json TEXT NOT NULL DEFAULT '[]',
     default_model TEXT,
     options_json TEXT NOT NULL DEFAULT '{}',
     has_key INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE task_assignments (
     task TEXT PRIMARY KEY,
     provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
     model TEXT NOT NULL,
     temperature REAL,
     max_output_tokens INTEGER NOT NULL
   );
   CREATE TABLE ai_requests (
     id TEXT PRIMARY KEY,
     created_at TEXT NOT NULL,
     task TEXT NOT NULL,
     operation TEXT NOT NULL,
     project_id TEXT,
     provider_id TEXT,
     provider_name TEXT,
     model TEXT,
     status TEXT NOT NULL,
     attempts INTEGER NOT NULL,
     input_tokens INTEGER NOT NULL DEFAULT 0,
     output_tokens INTEGER NOT NULL DEFAULT 0,
     duration_ms INTEGER NOT NULL,
     error TEXT
   );
   CREATE INDEX ai_requests_created ON ai_requests(created_at DESC);`,
];

export function openDatabase(file = join(env.dataDir, "calliope.db")): Database {
  const db = new Database(file, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  const current = (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.run(MIGRATIONS[v]!);
      db.run(`PRAGMA user_version = ${v + 1}`);
    })();
  }
  return db;
}

export const db = openDatabase(process.env.CALLIOPE_DB ?? join(env.dataDir, "calliope.db"));
