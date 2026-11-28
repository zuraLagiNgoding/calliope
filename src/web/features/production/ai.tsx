import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useRef, useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useAssignments, useProviders } from "../../lib/queries.ts";
import { settingsTabAtom, viewAtom } from "../../state.ts";
import { useToast } from "../../ui/feedback.tsx";
import { TASK_INFO, type AiTask } from "../../../shared/ai.ts";

/**
 * Runs an AI production endpoint: flushes pending edits first, supports
 * cancellation (which aborts the provider request server-side too), and
 * hands the updated document back.
 */
export function useAiRun<T>(flush: () => Promise<void>, onDone: (doc: T) => void) {
  const qc = useQueryClient();
  const toast = useToast();
  const [running, setRunning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const run = async (label: string, path: string, body: unknown) => {
    if (ctrl.current) return;
    setError(null);
    setRunning(label);
    const ac = new AbortController();
    ctrl.current = ac;
    try {
      await flush();
      const doc = await api.post<T>(path, body, ac.signal);
      onDone(doc);
      toast(`${label} complete`, "ok");
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError(errorMessage(e));
      }
    } finally {
      ctrl.current = null;
      setRunning(null);
      void qc.invalidateQueries({ queryKey: qk.requests });
      void qc.invalidateQueries({ queryKey: qk.usage });
    }
  };

  const cancel = () => ctrl.current?.abort();
  return { run, cancel, running, error, clearError: () => setError(null) };
}

export function AssignmentHint({ task }: { task: AiTask }) {
  const assignments = useAssignments();
  const providers = useProviders();
  const setView = useSetAtom(viewAtom);
  const setTab = useSetAtom(settingsTabAtom);
  const a = assignments.data?.find((x) => x.task === task);
  const p = providers.data?.find((x) => x.id === a?.providerId);
  if (assignments.isPending) return null;
  const go = () => {
    setTab("models");
    setView("settings");
  };
  if (!a || !p)
    return (
      <button onClick={go} className="text-left text-2xs text-warn hover:underline">
        No model assigned to {TASK_INFO[task].label}. Configure in Settings →
      </button>
    );
  return (
    <button onClick={go} className="truncate text-left text-2xs text-faint hover:text-muted" title="Change in Settings → AI Models">
      {TASK_INFO[task].label}: {p.name} · {a.model}
    </button>
  );
}
