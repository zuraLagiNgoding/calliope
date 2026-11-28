import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useAssignments, useProviders } from "../../lib/queries.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Input, NumberInput, Select } from "../../ui/form.tsx";
import { Section } from "../../ui/layout.tsx";
import { AI_TASKS, TASK_INFO, type AiTask, type Provider, type TaskAssignment, type TaskAssignmentInput } from "../../../shared/ai.ts";

export function TaskModels() {
  const providers = useProviders();
  const assignments = useAssignments();
  if (providers.isPending || assignments.isPending) return <Loading />;
  if (providers.isError || assignments.isError) return <Notice tone="error">{errorMessage(providers.error ?? assignments.error)}</Notice>;
  return (
    <div className="max-w-5xl">
      <Section>
        <p className="text-xs text-muted">
          Each AI task can use a different provider and model. Tasks without an assignment are unavailable; nothing falls back silently. Rendering and local
          editing never use AI.
        </p>
      </Section>
      {providers.data.length === 0 && (
        <div className="px-3 pt-3">
          <Notice tone="warn">Add a provider first.</Notice>
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="text-left text-2xs uppercase tracking-wide text-muted">
          <tr className="border-b border-border">
            <th className="px-3 py-1.5 font-medium">Task</th>
            <th className="w-44 px-1 py-1.5 font-medium">Provider</th>
            <th className="w-56 px-1 py-1.5 font-medium">Model</th>
            <th className="w-20 px-1 py-1.5 font-medium" title="Blank = provider default">Temp.</th>
            <th className="w-24 px-1 py-1.5 font-medium">Max output</th>
            <th className="w-28 px-3" />
          </tr>
        </thead>
        <tbody>
          {AI_TASKS.map((t) => (
            <TaskRow key={t} task={t} providers={providers.data} current={assignments.data.find((a) => a.task === t)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskRow({ task, providers, current }: { task: AiTask; providers: Provider[]; current: TaskAssignment | undefined }) {
  const qc = useQueryClient();
  const toast = useToast();
  const info = TASK_INFO[task];
  const [v, setV] = useState<TaskAssignmentInput>(
    current ?? { providerId: providers[0]?.id ?? "", model: providers[0]?.defaultModel ?? "", temperature: null, maxOutputTokens: 8192 },
  );
  const provider = providers.find((p) => p.id === v.providerId);
  const dirty = !current || JSON.stringify({ ...current, task: undefined }) !== JSON.stringify({ ...v, task: undefined });
  const listId = `models-${task}`;

  const save = useMutation({
    mutationFn: (body: TaskAssignmentInput | null) => api.put(`/ai/assignments/${task}`, body),
    onSuccess: (_d, body) => {
      void qc.invalidateQueries({ queryKey: qk.assignments });
      toast(body ? `${info.label} assigned` : `${info.label} cleared`, "ok");
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });

  return (
    <tr className="border-b border-border/60 align-top">
      <td className="px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="font-medium">{info.label}</span>
          {!info.implemented && <Badge>later phase</Badge>}
          {current && <Badge tone="ok">assigned</Badge>}
        </div>
        <div className="text-xs text-muted">{info.description}</div>
      </td>
      <td className="px-1 py-2">
        <Select
          value={v.providerId}
          onChange={(e) => {
            const p = providers.find((x) => x.id === e.target.value);
            setV({ ...v, providerId: e.target.value, model: p?.defaultModel ?? "" });
          }}
          disabled={!providers.length}
        >
          {!provider && <option value="">—</option>}
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </td>
      <td className="px-1 py-2">
        <Input list={listId} value={v.model} onChange={(e) => setV({ ...v, model: e.target.value })} className="font-mono text-xs" placeholder="model id" />
        <datalist id={listId}>
          {provider?.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </datalist>
      </td>
      <td className="px-1 py-2">
        <NumberInput allowEmpty value={v.temperature} min={0} max={2} step={0.1} onValue={(n) => setV({ ...v, temperature: n })} placeholder="default" />
      </td>
      <td className="px-1 py-2">
        <NumberInput value={v.maxOutputTokens} min={256} max={200000} step={256} onValue={(n) => n !== null && setV({ ...v, maxOutputTokens: Math.round(n) })} />
      </td>
      <td className="px-3 py-2 text-right whitespace-nowrap">
        {current && (
          <Button size="sm" variant="ghost" onClick={() => save.mutate(null)}>
            Clear
          </Button>
        )}
        <Button size="sm" variant={dirty ? "primary" : "secondary"} disabled={!v.providerId || !v.model.trim() || !dirty} loading={save.isPending} onClick={() => save.mutate({ ...v, model: v.model.trim() })}>
          Save
        </Button>
      </td>
    </tr>
  );
}
