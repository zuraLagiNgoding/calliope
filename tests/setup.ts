// Shared test isolation: one temp data dir / database / secret-store namespace
// for every suite, removed when the test process exits.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "calliope-test-"));
process.env.CALLIOPE_DATA_DIR = dir;
process.env.CALLIOPE_DB = join(dir, "test.db");
process.env.CALLIOPE_SECRET_SERVICE = "calliope-test";

process.on("exit", () => {
  try {
    const { db } = require("../src/server/db.ts") as typeof import("../src/server/db.ts");
    db.close();
  } catch {}
  rmSync(dir, { recursive: true, force: true });
});
