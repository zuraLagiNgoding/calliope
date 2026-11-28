// Calliope local server. Binds to 127.0.0.1 only and owns all filesystem,
// database, AI and (later) render-worker access; the UI talks to it over HTTP.
import { join, resolve } from "node:path";
import { env } from "./env.ts";
import { HttpError, json } from "./http.ts";
import { router } from "./routes.ts";

const WEB_DIST = resolve(import.meta.dir, "../../dist/web");
const ALLOWED_HOSTS = new Set([`127.0.0.1:${env.port}`, `localhost:${env.port}`, "127.0.0.1:5173", "localhost:5173"]);

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.slice(1);
  const file = Bun.file(resolve(WEB_DIST, rel));
  if (resolve(WEB_DIST, rel).startsWith(WEB_DIST) && (await file.exists())) return new Response(file);
  const index = Bun.file(join(WEB_DIST, "index.html"));
  if (await index.exists()) return new Response(index);
  return new Response("UI not built. Run `bun run build`, or use `bun run dev` during development.", { status: 404 });
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: env.port,
  idleTimeout: 0, // AI generation can legitimately take minutes
  async fetch(req) {
    const url = new URL(req.url);
    // DNS-rebinding guard: only answer requests addressed to localhost.
    if (!ALLOWED_HOSTS.has(req.headers.get("host") ?? "")) return new Response("Forbidden host", { status: 403 });
    if (!url.pathname.startsWith("/api/")) return serveStatic(url.pathname);
    // CSRF guard: a custom header cannot be sent cross-origin without a CORS preflight, which we never grant.
    if (req.method !== "GET" && req.headers.get("x-calliope") !== "1") return json({ error: "Missing X-Calliope header" }, 403);
    try {
      return (await router.handle(req)) ?? json({ error: "Not found" }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, details: e.details }, e.status);
      console.error(`[${req.method} ${url.pathname}]`, e);
      return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
    }
  },
});

console.log(`Calliope server on http://${server.hostname}:${server.port}  (data: ${env.dataDir})`);
