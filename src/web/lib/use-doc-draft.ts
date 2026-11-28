// Local draft of a project document with debounced autosave.
//
// Edits apply to the draft immediately and are written to disk ~600ms after
// the last change. AI operations call flush() first so the server always works
// on the latest text, then hand the server's result to replace().
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./api.ts";
import { qk } from "./queries.ts";
import { Script, Storyboard } from "../../shared/domain.ts";

export type SaveState = "saved" | "pending" | "saving" | "error";
type Kind = "script" | "storyboard";
type DocOf<K extends Kind> = K extends "script" ? Script : Storyboard;

const DEBOUNCE_MS = 600;
const SCHEMAS = { script: Script, storyboard: Storyboard };

export function useDocDraft<K extends Kind>(projectId: string, kind: K, server: DocOf<K> | undefined) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<DocOf<K> | undefined>(server);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<DocOf<K> | undefined>(server);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);

  // Adopt server data when we have no unsaved local edits.
  useEffect(() => {
    if (server && !dirty.current) {
      latest.current = server;
      setDraft(server);
    }
  }, [server]);

  const save = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inflight.current) await inflight.current;
    if (!dirty.current || !latest.current) return;
    const snapshot = latest.current;
    // Validate locally with the shared schema; never send a document the server would reject.
    const check = SCHEMAS[kind].safeParse(snapshot);
    if (!check.success) {
      const issue = check.error.issues[0]!;
      const msg = `Not saved: ${issue.path.join(".")} ${issue.message}`;
      setError(msg);
      setState("error");
      throw new Error(msg);
    }
    dirty.current = false;
    setState("saving");
    inflight.current = (async () => {
      try {
        const saved = await api.put<DocOf<K>>(`/projects/${projectId}/${kind}`, snapshot);
        qc.setQueryData(qk.doc(projectId, kind), saved);
        setError(null);
        setState(dirty.current ? "pending" : "saved");
      } catch (e) {
        dirty.current = true;
        setError(errorMessage(e));
        setState("error");
        throw e;
      } finally {
        inflight.current = null;
      }
    })();
    return inflight.current;
  }, [projectId, kind, qc]);

  const update = useCallback(
    (fn: (d: DocOf<K>) => DocOf<K>) => {
      if (!latest.current) return;
      const next = fn(latest.current);
      latest.current = next;
      dirty.current = true;
      setDraft(next);
      setState("pending");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save().catch(() => undefined), DEBOUNCE_MS);
    },
    [save],
  );

  const flush = useCallback(() => save(), [save]);

  const replace = useCallback(
    (doc: DocOf<K>) => {
      if (timer.current) clearTimeout(timer.current);
      dirty.current = false;
      latest.current = doc;
      setDraft(doc);
      setState("saved");
      qc.setQueryData(qk.doc(projectId, kind), doc);
      void qc.invalidateQueries({ queryKey: qk.history(projectId, kind) });
    },
    [projectId, kind, qc],
  );

  // Save on unmount / project switch and warn before closing with unsaved edits.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      if (dirty.current) void save().catch(() => undefined);
    };
  }, [save]);

  return { draft, update, flush, replace, state, error };
}
