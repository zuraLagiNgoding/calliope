import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Plug, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useProviders } from "../../lib/queries.ts";
import { cn } from "../../lib/utils.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Empty, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Checkbox, Field, Input, NumberInput, Select } from "../../ui/form.tsx";
import { Panel, PanelTitle, ResizeHandle, Section, Split } from "../../ui/layout.tsx";
import {
  AI_PROTOCOLS,
  PROTOCOL_DEFAULT_BASE_URL,
  PROTOCOL_LABELS,
  type AiProtocol,
  type ModelInfo,
  type Provider,
  type ProviderInput,
} from "../../../shared/ai.ts";

type TestResult = { ok: boolean; latencyMs: number; method: string; message: string };

const blankModel = (id: string): ModelInfo => ({ id, label: "", contextWindow: null, maxOutputTokens: null, jsonMode: false, vision: false });

const newProvider = (): ProviderInput => ({
  name: "",
  protocol: "openai",
  baseUrl: PROTOCOL_DEFAULT_BASE_URL.openai,
  models: [],
  defaultModel: null,
  options: { maxTokensParam: "max_tokens", timeoutSec: 180, maxRetries: 2 },
});

export function ProvidersPanel() {
  const providers = useProviders();
  const [sel, setSel] = useState<string | "new" | null>(null);
  const current = providers.data?.find((p) => p.id === sel);
  const effective = sel === "new" ? "new" : (current?.id ?? providers.data?.[0]?.id ?? null);
  const shown = effective === "new" ? null : providers.data?.find((p) => p.id === effective);

  return (
    <Split id="providers">
      <Panel id="list" defaultSize={230} minSize={180} maxSize={360} groupResizeBehavior="preserve-pixel-size">
        <div className="flex h-full flex-col">
          <PanelTitle
            actions={
              <Button size="icon" variant="ghost" aria-label="Add provider" onClick={() => setSel("new")}>
                <Plus />
              </Button>
            }
          >
            Providers
          </PanelTitle>
          <div className="min-h-0 flex-1 overflow-auto py-1">
            {providers.isPending && <Loading />}
            {providers.data?.length === 0 && effective !== "new" && <p className="px-3 py-2 text-xs text-faint">No providers configured.</p>}
            {providers.data?.map((p) => (
              <button
                key={p.id}
                onClick={() => setSel(p.id)}
                className={cn("flex w-full flex-col px-3 py-1.5 text-left hover:bg-raised", effective === p.id && "bg-raised")}
              >
                <span className="truncate text-sm">{p.name}</span>
                <span className="truncate text-2xs text-faint">
                  {PROTOCOL_LABELS[p.protocol]} · {p.models.length} models{p.hasKey ? "" : " · no key"}
                </span>
              </button>
            ))}
            {effective === "new" && <div className="bg-raised px-3 py-1.5 text-sm">New provider</div>}
          </div>
        </div>
      </Panel>
      <ResizeHandle />
      <Panel id="editor" minSize={420}>
        <div className="h-full overflow-auto">
          {effective === "new" ? (
            <ProviderEditor key="new" initial={newProvider()} onSaved={(p) => setSel(p.id)} onCancel={() => setSel(null)} />
          ) : shown ? (
            <ProviderEditor key={shown.id + shown.updatedAt} provider={shown} initial={shown} onSaved={(p) => setSel(p.id)} onDeleted={() => setSel(null)} />
          ) : (
            !providers.isPending && (
              <Empty title="No AI providers" action={<Button size="sm" variant="primary" onClick={() => setSel("new")}><Plus /> Add provider</Button>}>
                Add any OpenAI-, Anthropic- or Gemini-compatible endpoint, including local servers such as Ollama or LM Studio. AI is only used for writing and planning tasks.
              </Empty>
            )
          )}
        </div>
      </Panel>
    </Split>
  );
}

function ProviderEditor({
  provider,
  initial,
  onSaved,
  onCancel,
  onDeleted,
}: {
  provider?: Provider;
  initial: ProviderInput;
  onSaved: (p: Provider) => void;
  onCancel?: () => void;
  onDeleted?: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState<ProviderInput>({
    name: initial.name,
    protocol: initial.protocol,
    baseUrl: initial.baseUrl,
    models: initial.models,
    defaultModel: initial.defaultModel,
    options: initial.options,
  });
  const [apiKey, setApiKey] = useState("");
  const [newModel, setNewModel] = useState("");
  const [test, setTest] = useState<TestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isNew = !provider;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.providers });
    void qc.invalidateQueries({ queryKey: qk.assignments });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (isNew) return api.post<Provider>("/providers", { ...v, ...(apiKey.trim() && { apiKey: apiKey.trim() }) });
      const p = await api.put<Provider>(`/providers/${provider.id}`, v);
      if (apiKey.trim()) return api.put<Provider>(`/providers/${provider.id}/key`, { apiKey: apiKey.trim() });
      return p;
    },
    onSuccess: (p) => {
      setApiKey("");
      setError(null);
      toast("Provider saved", "ok");
      refresh();
      onSaved(p);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const removeKey = useMutation({
    mutationFn: () => api.put<Provider>(`/providers/${provider!.id}/key`, { apiKey: "" }),
    onSuccess: () => {
      toast("API key removed from the credential store", "ok");
      refresh();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: () => api.delete(`/providers/${provider!.id}`),
    onSuccess: () => {
      refresh();
      onDeleted?.();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const testMut = useMutation({
    mutationFn: () => api.post<TestResult>(`/providers/${provider!.id}/test`),
    onSuccess: setTest,
    onError: (e) => setTest({ ok: false, latencyMs: 0, method: "", message: errorMessage(e) }),
  });
  const fetchMut = useMutation({
    mutationFn: () => api.post<ModelInfo[]>(`/providers/${provider!.id}/models/fetch`),
    onSuccess: (models) => {
      const known = new Map(v.models.map((m) => [m.id, m]));
      // Keep user-edited metadata for models we already have.
      const merged = [...v.models, ...models.filter((m) => !known.has(m.id))];
      setV({ ...v, models: merged, defaultModel: v.defaultModel ?? merged[0]?.id ?? null });
      toast(`${models.length} models found · ${merged.length - v.models.length} new. Save to keep them.`, "ok");
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const setModel = (id: string, patch: Partial<ModelInfo>) => setV({ ...v, models: v.models.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const addModel = () => {
    const id = newModel.trim();
    if (!id || v.models.some((m) => m.id === id)) return;
    setV({ ...v, models: [...v.models, blankModel(id)], defaultModel: v.defaultModel ?? id });
    setNewModel("");
  };

  return (
    <form
      className="max-w-3xl"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Section title={isNew ? "New provider" : v.name || "Provider"}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Local Ollama" required maxLength={100} />
          </Field>
          <Field label="API protocol">
            <Select
              value={v.protocol}
              onChange={(e) => {
                const protocol = e.target.value as AiProtocol;
                const wasDefault = Object.values(PROTOCOL_DEFAULT_BASE_URL).includes(v.baseUrl) || !v.baseUrl;
                setV({ ...v, protocol, baseUrl: wasDefault ? PROTOCOL_DEFAULT_BASE_URL[protocol] : v.baseUrl });
              }}
            >
              {AI_PROTOCOLS.map((p) => (
                <option key={p} value={p}>
                  {PROTOCOL_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Base URL" className="col-span-2" hint={v.protocol === "openai" ? "Requests go to {base}/chat/completions" : v.protocol === "anthropic" ? "Requests go to {base}/messages" : "Requests go to {base}/models/{model}:generateContent"}>
            <Input value={v.baseUrl} onChange={(e) => setV({ ...v, baseUrl: e.target.value })} required className="font-mono text-xs" />
          </Field>
          <Field
            label="API key"
            className="col-span-2"
            hint={provider?.hasKey ? "A key is stored in the OS credential store. Enter a new one to replace it." : "Stored in the OS credential store, never in files. Leave empty for local servers that need no key."}
          >
            <div className="flex gap-2">
              <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={provider?.hasKey ? "••••••••  (stored)" : ""} />
              {provider?.hasKey && (
                <Button variant="ghost" onClick={() => removeKey.mutate()} loading={removeKey.isPending}>
                  <KeyRound /> Remove key
                </Button>
              )}
            </div>
          </Field>
        </div>
      </Section>

      <Section
        title={`Models · ${v.models.length}`}
        actions={
          !isNew && (
            <Button size="sm" variant="ghost" onClick={() => fetchMut.mutate()} loading={fetchMut.isPending} title="Query the provider's model list (no tokens used)">
              <Download /> Fetch from provider
            </Button>
          )
        }
      >
        {v.models.length > 0 && (
          <table className="mb-2 w-full text-sm">
            <thead className="text-left text-2xs uppercase tracking-wide text-muted">
              <tr>
                <th className="py-1 font-medium">Model id</th>
                <th className="w-24 py-1 font-medium">Context</th>
                <th className="w-24 py-1 font-medium">Max out</th>
                <th className="w-20 py-1 font-medium" title="Provider-native JSON output mode">JSON mode</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {v.models.map((m) => (
                <tr key={m.id} className="border-t border-border/60">
                  <td className="py-1 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs">{m.id}</span>
                      {v.defaultModel === m.id && <Badge tone="accent">default</Badge>}
                    </div>
                    {m.label && <div className="truncate text-2xs text-faint">{m.label}</div>}
                  </td>
                  <td className="pr-1">
                    <NumberInput className="h-6 text-xs" allowEmpty value={m.contextWindow} min={1} onValue={(n) => setModel(m.id, { contextWindow: n === null ? null : Math.round(n) })} />
                  </td>
                  <td className="pr-1">
                    <NumberInput className="h-6 text-xs" allowEmpty value={m.maxOutputTokens} min={1} onValue={(n) => setModel(m.id, { maxOutputTokens: n === null ? null : Math.round(n) })} />
                  </td>
                  <td>
                    <Checkbox label="" checked={m.jsonMode} onChange={(e) => setModel(m.id, { jsonMode: e.target.checked })} />
                  </td>
                  <td className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Remove model"
                      onClick={() => setV({ ...v, models: v.models.filter((x) => x.id !== m.id), defaultModel: v.defaultModel === m.id ? null : v.defaultModel })}
                    >
                      <X />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex gap-2">
          <Input
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addModel();
              }
            }}
            placeholder="Add model id manually"
            className="font-mono text-xs"
          />
          <Button onClick={addModel} disabled={!newModel.trim()}>
            <Plus /> Add
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Field label="Default model">
            <Select value={v.defaultModel ?? ""} onChange={(e) => setV({ ...v, defaultModel: e.target.value || null })}>
              <option value="">None</option>
              {v.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      <Section title="Request policy">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Timeout (sec)">
            <NumberInput value={v.options.timeoutSec} min={5} max={900} onValue={(n) => n !== null && setV({ ...v, options: { ...v.options, timeoutSec: Math.round(n) } })} />
          </Field>
          <Field label="Retries" hint="On 429, 5xx, timeouts and network errors">
            <NumberInput value={v.options.maxRetries} min={0} max={6} onValue={(n) => n !== null && setV({ ...v, options: { ...v.options, maxRetries: Math.round(n) } })} />
          </Field>
          {v.protocol === "openai" && (
            <Field label="Token limit parameter" hint="Newer OpenAI models need max_completion_tokens">
              <Select value={v.options.maxTokensParam} onChange={(e) => setV({ ...v, options: { ...v.options, maxTokensParam: e.target.value as "max_tokens" | "max_completion_tokens" } })}>
                <option value="max_tokens">max_tokens</option>
                <option value="max_completion_tokens">max_completion_tokens</option>
              </Select>
            </Field>
          )}
        </div>
      </Section>

      <div className="flex flex-col gap-2 px-3 py-3">
        {error && <Notice tone="error">{error}</Notice>}
        {test && (
          <Notice tone={test.ok ? "ok" : "error"}>
            {test.message}
            {test.ok && ` (${test.latencyMs} ms)`}
          </Notice>
        )}
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!v.name.trim() || !v.baseUrl.trim()}>
            {isNew ? "Add provider" : "Save"}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          {!isNew && (
            <Button variant="outline" onClick={() => testMut.mutate()} loading={testMut.isPending} title="Saved settings are tested; save first if you changed them">
              <Plug /> Test connection
            </Button>
          )}
          <span className="flex-1" />
          {!isNew && (
            <Button variant="danger" onClick={() => del.mutate()} loading={del.isPending}>
              <Trash2 /> Delete
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
