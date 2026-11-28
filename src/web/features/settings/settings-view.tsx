import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useAiRequests, useAiUsage, useSettings, useTools } from "../../lib/queries.ts";
import { cn, formatRelative } from "../../lib/utils.ts";
import { settingsTabAtom, themeAtom, type SettingsTab } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Empty, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Field, Input } from "../../ui/form.tsx";
import { Section, Segmented, Toolbar } from "../../ui/layout.tsx";
import { ProvidersPanel } from "./providers-panel.tsx";
import { TaskModels } from "./task-models.tsx";
import { TASK_INFO } from "../../../shared/ai.ts";
import type { AppSettings } from "../../../shared/api.ts";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "providers", label: "AI Providers" },
  { id: "models", label: "AI Models" },
  { id: "usage", label: "AI Usage" },
  { id: "tools", label: "Local Tools" },
  { id: "general", label: "General" },
];

export function SettingsView() {
  const [tab, setTab] = useAtom(settingsTabAtom);
  return (
    <div className="flex h-full">
      <div className="w-44 shrink-0 border-r border-border bg-panel">
        <Toolbar>
          <h1 className="text-sm font-semibold">Settings</h1>
        </Toolbar>
        <div className="py-1">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cn("flex h-7 w-full items-center px-3 text-sm hover:bg-raised", tab === t.id ? "bg-raised text-fg" : "text-muted")}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-auto">
        {tab === "providers" && <ProvidersPanel />}
        {tab === "models" && <TaskModels />}
        {tab === "usage" && <UsagePanel />}
        {tab === "tools" && <ToolsPanel />}
        {tab === "general" && <GeneralPanel />}
      </div>
    </div>
  );
}

function UsagePanel() {
  const usage = useAiUsage();
  const requests = useAiRequests();
  const totals = (usage.data ?? []).reduce((t, u) => ({ in: t.in + u.inputTokens, out: t.out + u.outputTokens, n: t.n + u.requests }), { in: 0, out: 0, n: 0 });
  return (
    <div className="max-w-5xl">
      <Section title="Token usage by task">
        {usage.isPending ? (
          <Loading />
        ) : !usage.data?.length ? (
          <p className="text-xs text-faint">No AI requests yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-2xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-1 font-medium">Task</th>
                <th className="py-1 text-right font-medium">Requests</th>
                <th className="py-1 text-right font-medium">Errors</th>
                <th className="py-1 text-right font-medium">Input tokens</th>
                <th className="py-1 text-right font-medium">Output tokens</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {usage.data.map((u) => (
                <tr key={u.task} className="border-t border-border/60">
                  <td className="py-1">{TASK_INFO[u.task]?.label ?? u.task}</td>
                  <td className="text-right">{u.requests}</td>
                  <td className="text-right">{u.errors}</td>
                  <td className="text-right">{u.inputTokens.toLocaleString()}</td>
                  <td className="text-right">{u.outputTokens.toLocaleString()}</td>
                </tr>
              ))}
              <tr className="border-t border-border font-medium">
                <td className="py-1">Total</td>
                <td className="text-right">{totals.n}</td>
                <td />
                <td className="text-right">{totals.in.toLocaleString()}</td>
                <td className="text-right">{totals.out.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Request history" className="border-b-0">
        {requests.isPending ? (
          <Loading />
        ) : !requests.data?.length ? (
          <p className="text-xs text-faint">Nothing yet.</p>
        ) : (
          <table className="w-full table-fixed text-sm">
            <thead className="text-left text-2xs uppercase tracking-wide text-muted">
              <tr>
                <th className="w-24 py-1 font-medium">When</th>
                <th className="w-52 py-1 font-medium">Operation</th>
                <th className="py-1 font-medium">Model</th>
                <th className="w-20 py-1 text-right font-medium">Tokens</th>
                <th className="w-16 py-1 text-right font-medium">Time</th>
                <th className="w-14 py-1 text-right font-medium">Tries</th>
              </tr>
            </thead>
            <tbody>
              {requests.data.map((r) => (
                <tr key={r.id} className="border-t border-border/60 align-top">
                  <td className="py-1 text-xs text-muted" title={new Date(r.createdAt).toLocaleString()}>
                    {formatRelative(r.createdAt)}
                  </td>
                  <td className="py-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs">{r.operation}</span>
                      {r.status === "error" && <Badge tone="danger">error</Badge>}
                    </div>
                    {r.error && <div className="mt-0.5 text-2xs break-words text-danger">{r.error}</div>}
                  </td>
                  <td className="truncate py-1 text-xs text-muted">
                    {r.providerName} · {r.model}
                  </td>
                  <td className="py-1 text-right text-xs tabular-nums">{(r.inputTokens + r.outputTokens).toLocaleString()}</td>
                  <td className="py-1 text-right text-xs text-muted tabular-nums">{(r.durationMs / 1000).toFixed(1)}s</td>
                  <td className="py-1 text-right text-xs text-muted tabular-nums">{r.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function useSaveSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<AppSettings>) => api.put<AppSettings>("/settings", patch),
    onSuccess: (s) => {
      qc.setQueryData(qk.settings, s);
      void qc.invalidateQueries({ queryKey: qk.tools });
      toast("Settings saved", "ok");
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
}

function ToolsPanel() {
  const qc = useQueryClient();
  const tools = useTools();
  const settings = useSettings();
  const save = useSaveSettings();
  const [refreshing, setRefreshing] = useState(false);
  const [paths, setPaths] = useState<{ blender: string; ffmpeg: string } | null>(null);
  const p = paths ?? { blender: settings.data?.blenderPath ?? "", ffmpeg: settings.data?.ffmpegPath ?? "" };

  const refresh = async () => {
    setRefreshing(true);
    try {
      qc.setQueryData(qk.tools, await api.get("/tools?refresh=1"));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <Section
        title="Detected tools"
        actions={
          <Button size="sm" variant="ghost" onClick={refresh} loading={refreshing}>
            <RefreshCw /> Re-scan
          </Button>
        }
      >
        {tools.isPending ? (
          <Loading label="Scanning…" />
        ) : tools.isError ? (
          <Notice tone="error">{errorMessage(tools.error)}</Notice>
        ) : (
          <div className="flex flex-col">
            {tools.data.map((t) => (
              <div key={t.id} className="border-t border-border/60 py-2 first:border-t-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{t.label}</span>
                  {t.found ? <Badge tone="ok">found</Badge> : <Badge tone="warn">not found</Badge>}
                  {t.version && <span className="font-mono text-2xs text-muted">{t.version}</span>}
                </div>
                {t.path && <div className="font-mono text-2xs break-all text-faint">{t.path}</div>}
                <div className="mt-0.5 text-xs text-muted">{t.note}</div>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Executable overrides">
        <div className="flex flex-col gap-2">
          <Field label="Blender executable" hint="Leave empty to auto-detect">
            <Input className="font-mono text-xs" value={p.blender} onChange={(e) => setPaths({ ...p, blender: e.target.value })} placeholder="C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" />
          </Field>
          <Field label="FFmpeg executable" hint="Leave empty to use ffmpeg on PATH">
            <Input className="font-mono text-xs" value={p.ffmpeg} onChange={(e) => setPaths({ ...p, ffmpeg: e.target.value })} />
          </Field>
          <div>
            <Button size="sm" variant="primary" loading={save.isPending} onClick={() => save.mutate({ blenderPath: p.blender.trim() || null, ffmpegPath: p.ffmpeg.trim() || null })}>
              Save
            </Button>
          </div>
        </div>
      </Section>
    </div>
  );
}

function GeneralPanel() {
  const settings = useSettings();
  const save = useSaveSettings();
  const [theme, setTheme] = useAtom(themeAtom);
  const [root, setRoot] = useState<string | null>(null);
  if (settings.isPending) return <Loading />;
  if (settings.isError) return <Empty title="Settings unavailable">{errorMessage(settings.error)}</Empty>;
  const value = root ?? settings.data.projectsRoot;
  return (
    <div className="max-w-3xl">
      <Section title="Projects">
        <Field label="Default location for new projects" hint="Existing projects stay where they are.">
          <div className="flex gap-2">
            <Input className="font-mono text-xs" value={value} onChange={(e) => setRoot(e.target.value)} />
            <Button variant="primary" disabled={!value.trim() || value === settings.data.projectsRoot} loading={save.isPending} onClick={() => save.mutate({ projectsRoot: value.trim() })}>
              Save
            </Button>
          </div>
        </Field>
      </Section>
      <Section title="Appearance">
        <Segmented
          value={theme}
          onChange={setTheme}
          options={[
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
          ]}
        />
      </Section>
    </div>
  );
}
