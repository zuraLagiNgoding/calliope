import { useAtom } from "jotai";
import { ArrowDown, ArrowUp, Copy, MoreHorizontal, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn, moveItem } from "../../lib/utils.ts";
import { scriptSelectionAtom } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Notice } from "../../ui/feedback.tsx";
import { Field, Input, NumberInput, Select, Textarea } from "../../ui/form.tsx";
import { Panel, PanelTitle, ResizeHandle, Section, Split } from "../../ui/layout.tsx";
import { Menu } from "../../ui/menu.tsx";
import { AssignmentHint, useAiRun } from "./ai.tsx";
import {
  estimateSectionDuration,
  formatDuration,
  newId,
  scriptDuration,
  slugifyCharacterId,
  type Character,
  type DialogueLine,
  type ProjectInfo,
  type Script,
  type ScriptSection,
} from "../../../shared/domain.ts";

type Props = {
  project: ProjectInfo;
  script: Script;
  update: (fn: (s: Script) => Script) => void;
  flush: () => Promise<void>;
  replace: (s: Script) => void;
};

export function ScriptWorkspace(props: Props) {
  const { script } = props;
  const [sel, setSel] = useAtom(scriptSelectionAtom);
  const section = script.sections.find((s) => s.id === sel);
  const effectiveSel = ["overview", "synopsis", "cast"].includes(sel) || section ? sel : "overview";

  return (
    <Split id="script">
      <Panel id="outline" defaultSize={240} minSize={180} maxSize={420} groupResizeBehavior="preserve-pixel-size">
        <Outline {...props} sel={effectiveSel} setSel={setSel} />
      </Panel>
      <ResizeHandle />
      <Panel id="editor" minSize={360}>
        <div className="h-full overflow-auto">
          <div className="mx-auto max-w-3xl px-6 py-4">
            {effectiveSel === "overview" && <OverviewEditor {...props} />}
            {effectiveSel === "synopsis" && <SynopsisEditor {...props} />}
            {effectiveSel === "cast" && <CastEditor {...props} />}
            {section && <SectionEditor {...props} section={section} index={script.sections.indexOf(section)} />}
          </div>
        </div>
      </Panel>
      <ResizeHandle />
      <Panel id="ai" defaultSize={300} minSize={240} maxSize={480} groupResizeBehavior="preserve-pixel-size">
        <ScriptAiPanel {...props} sel={effectiveSel} section={section} />
      </Panel>
    </Split>
  );
}

// ---------------------------------------------------------------- outline

function Outline({ script, update, sel, setSel }: Props & { sel: string; setSel: (s: string) => void }) {
  const addSection = () => {
    const id = newId("sec");
    update((s) => ({
      ...s,
      sections: [...s.sections, { id, heading: `Scene ${s.sections.length + 1}`, description: "", dialogue: [], estimatedDurationSec: 0 }],
    }));
    setSel(id);
  };
  const item = (key: string, label: string, meta?: string) => (
    <button
      key={key}
      onClick={() => setSel(key)}
      className={cn("flex h-7 w-full items-center gap-2 px-3 text-left text-sm hover:bg-raised", sel === key && "bg-raised text-fg", sel !== key && "text-muted")}
    >
      <span className="flex-1 truncate">{label}</span>
      {meta && <span className="text-2xs text-faint tabular-nums">{meta}</span>}
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-panel">
      <PanelTitle>Script</PanelTitle>
      <div className="py-1">
        {item("overview", "Overview")}
        {item("synopsis", "Synopsis")}
        {item("cast", "Cast", String(script.characters.length))}
      </div>
      <PanelTitle
        actions={
          <Button size="icon" variant="ghost" onClick={addSection} aria-label="Add section">
            <Plus />
          </Button>
        }
      >
        Sections · {formatDuration(scriptDuration(script))}
      </PanelTitle>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {script.sections.length === 0 && <p className="px-3 py-2 text-xs text-faint">No sections. Add one or generate a script.</p>}
        {script.sections.map((s, i) => (
          <div key={s.id} className={cn("group flex items-center hover:bg-raised", sel === s.id && "bg-raised")}>
            <button onClick={() => setSel(s.id)} className={cn("flex h-7 min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm", sel === s.id ? "text-fg" : "text-muted")}>
              <span className="w-4 shrink-0 text-right text-2xs text-faint tabular-nums">{i + 1}</span>
              <span className="truncate">{s.heading}</span>
            </button>
            <span className="pr-1 text-2xs text-faint tabular-nums group-hover:hidden">
              {formatDuration(s.estimatedDurationSec || estimateSectionDuration(s))}
            </span>
            <div className="hidden pr-1 group-hover:block">
              <Menu
                trigger={
                  <Button size="icon" variant="ghost" className="size-5" aria-label="Section actions">
                    <MoreHorizontal />
                  </Button>
                }
                items={[
                  { label: "Move up", icon: <ArrowUp />, disabled: i === 0, onSelect: () => update((x) => ({ ...x, sections: moveItem(x.sections, i, i - 1) })) },
                  {
                    label: "Move down",
                    icon: <ArrowDown />,
                    disabled: i === script.sections.length - 1,
                    onSelect: () => update((x) => ({ ...x, sections: moveItem(x.sections, i, i + 1) })),
                  },
                  {
                    label: "Duplicate",
                    icon: <Copy />,
                    onSelect: () =>
                      update((x) => {
                        const copy = { ...structuredClone(s), id: newId("sec"), heading: `${s.heading} (copy)` };
                        const sections = x.sections.slice();
                        sections.splice(i + 1, 0, copy);
                        return { ...x, sections };
                      }),
                  },
                  "separator",
                  {
                    label: "Delete",
                    icon: <Trash2 />,
                    danger: true,
                    onSelect: () => {
                      update((x) => ({ ...x, sections: x.sections.filter((y) => y.id !== s.id) }));
                      if (sel === s.id) setSel("overview");
                    },
                  },
                ]}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editors

const H = ({ children, meta }: { children: ReactNode; meta?: ReactNode }) => (
  <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-border pb-2">
    <h2 className="text-sm font-semibold">{children}</h2>
    {meta && <span className="text-xs text-muted">{meta}</span>}
  </div>
);

function OverviewEditor({ script, update }: Props) {
  const set = (patch: Partial<Script>) => update((s) => ({ ...s, ...patch }));
  return (
    <div className="flex flex-col gap-3">
      <H meta={`Estimated ${formatDuration(scriptDuration(script))} of ${formatDuration(script.targetDurationSec)} target`}>Overview</H>
      <Field label="Title">
        <Input value={script.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} />
      </Field>
      <Field label="Logline">
        <Textarea value={script.logline} onChange={(e) => set({ logline: e.target.value })} rows={2} maxLength={600} />
      </Field>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Genre">
          <Input value={script.genre} onChange={(e) => set({ genre: e.target.value })} maxLength={100} />
        </Field>
        <Field label="Tone">
          <Input value={script.tone} onChange={(e) => set({ tone: e.target.value })} maxLength={200} />
        </Field>
        <Field label="Language">
          <Input value={script.language} onChange={(e) => set({ language: e.target.value })} maxLength={64} />
        </Field>
        <Field label="Target (sec)">
          <NumberInput value={script.targetDurationSec} min={0} max={36000} onValue={(n) => n !== null && set({ targetDurationSec: n })} />
        </Field>
      </div>
    </div>
  );
}

function SynopsisEditor({ script, update }: Props) {
  return (
    <div>
      <H meta={`${script.synopsis.split(/\s+/).filter(Boolean).length} words`}>Synopsis</H>
      <Textarea
        className="min-h-64 text-sm leading-relaxed"
        value={script.synopsis}
        onChange={(e) => update((s) => ({ ...s, synopsis: e.target.value }))}
        maxLength={12000}
        placeholder="The full narrative arc in prose."
      />
    </div>
  );
}

function CastEditor({ script, update }: Props) {
  const [name, setName] = useState("");
  const usage = (id: string) => script.sections.reduce((n, s) => n + s.dialogue.filter((d) => d.characterId === id).length, 0);
  const setChar = (id: string, patch: Partial<Character>) =>
    update((s) => ({ ...s, characters: s.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const add = () => {
    if (!name.trim()) return;
    update((s) => {
      const id = slugifyCharacterId(name, new Set(s.characters.map((c) => c.id)));
      return { ...s, characters: [...s.characters, { id, name: name.trim(), role: "", description: "" }] };
    });
    setName("");
  };

  return (
    <div>
      <H meta={`${script.characters.length} characters`}>Cast</H>
      <div className="flex flex-col">
        {script.characters.map((c) => {
          const used = usage(c.id);
          return (
            <div key={c.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 border-b border-border py-2.5">
              <Field label="Name">
                <Input value={c.name} onChange={(e) => setChar(c.id, { name: e.target.value })} maxLength={120} />
              </Field>
              <Field label="Role">
                <Input value={c.role} onChange={(e) => setChar(c.id, { role: e.target.value })} maxLength={200} />
              </Field>
              <div className="flex items-end">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remove character"
                  disabled={used > 0}
                  title={used > 0 ? `Used in ${used} dialogue lines` : "Remove"}
                  onClick={() => update((s) => ({ ...s, characters: s.characters.filter((x) => x.id !== c.id) }))}
                >
                  <Trash2 />
                </Button>
              </div>
              <Field label="Description" className="col-span-2">
                <Textarea value={c.description} onChange={(e) => setChar(c.id, { description: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <div className="self-start pt-5 text-right font-mono text-2xs text-faint" title="Stable id used by dialogue and scenes">
                {c.id}
                <div>{used} lines</div>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New character name" maxLength={120} />
        <Button type="submit" disabled={!name.trim()}>
          <Plus /> Add
        </Button>
      </form>
    </div>
  );
}

function SectionEditor({ script, update, section, index }: Props & { section: ScriptSection; index: number }) {
  const set = (patch: Partial<ScriptSection>) =>
    update((s) => ({ ...s, sections: s.sections.map((x) => (x.id === section.id ? { ...x, ...patch } : x)) }));
  const setLine = (i: number, patch: Partial<DialogueLine>) => set({ dialogue: section.dialogue.map((d, j) => (j === i ? { ...d, ...patch } : d)) });
  const estimate = estimateSectionDuration(section);

  return (
    <div className="flex flex-col gap-3">
      <H meta={`Section ${index + 1} of ${script.sections.length}`}>{section.heading || "Untitled section"}</H>
      <div className="grid grid-cols-[1fr_120px] gap-3">
        <Field label="Heading">
          <Input value={section.heading} onChange={(e) => set({ heading: e.target.value })} maxLength={300} placeholder="INT. LIGHTHOUSE - NIGHT" />
        </Field>
        <Field label="Duration (sec)" hint={`auto ≈ ${estimate}s`}>
          <NumberInput value={section.estimatedDurationSec || null} allowEmpty placeholder={String(estimate)} min={0} max={3600} onValue={(n) => set({ estimatedDurationSec: n ?? 0 })} />
        </Field>
      </div>
      <Field label="Action / scene description">
        <Textarea value={section.description} onChange={(e) => set({ description: e.target.value })} rows={4} maxLength={4000} />
      </Field>

      <div className="mt-1">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-2xs font-medium uppercase tracking-wide text-muted">Dialogue · {section.dialogue.length}</span>
        </div>
        {section.dialogue.length === 0 && <p className="py-2 text-xs text-faint">No dialogue in this section.</p>}
        <div className="flex flex-col">
          {section.dialogue.map((d, i) => (
            <div key={i} className="group grid grid-cols-[150px_1fr_auto] gap-2 border-t border-border py-1.5">
              <div className="flex flex-col gap-1">
                <Select value={d.characterId ?? ""} onChange={(e) => setLine(i, { characterId: e.target.value || null })}>
                  <option value="">Narrator</option>
                  {script.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {d.characterId && !script.characters.some((c) => c.id === d.characterId) && <option value={d.characterId}>{d.characterId} (unknown)</option>}
                </Select>
                <Input className="h-6 text-xs" value={d.direction} placeholder="direction" onChange={(e) => setLine(i, { direction: e.target.value })} maxLength={300} />
              </div>
              <Textarea className="min-h-13" value={d.line} rows={2} onChange={(e) => setLine(i, { line: e.target.value })} maxLength={2000} />
              <div className="flex flex-col opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => set({ dialogue: moveItem(section.dialogue, i, i - 1) })}>
                  <ArrowUp />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === section.dialogue.length - 1} onClick={() => set({ dialogue: moveItem(section.dialogue, i, i + 1) })}>
                  <ArrowDown />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Delete line" onClick={() => set({ dialogue: section.dialogue.filter((_, j) => j !== i) })}>
                  <X />
                </Button>
              </div>
            </div>
          ))}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          onClick={() => set({ dialogue: [...section.dialogue, { characterId: section.dialogue.at(-1)?.characterId ?? null, line: "…", direction: "" }] })}
        >
          <Plus /> Add line
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- AI panel

function ScriptAiPanel({ project, script, flush, replace, sel, section }: Props & { sel: string; section: ScriptSection | undefined }) {
  const ai = useAiRun<Script>(flush, replace);
  const hasContent = script.sections.length > 0 || !!script.synopsis;
  const [brief, setBrief] = useState({
    premise: "",
    genre: script.genre,
    tone: script.tone,
    language: script.language || project.settings.language,
    targetDurationSec: script.targetDurationSec || 60,
    characterHints: "",
  });
  const [instruction, setInstruction] = useState("");
  const [showBrief, setShowBrief] = useState(!hasContent);
  const target = sel === "synopsis" ? "synopsis" : sel === "cast" ? "characters" : section ? "section" : null;
  const targetLabel = target === "synopsis" ? "synopsis" : target === "characters" ? "cast" : section ? `“${section.heading}”` : "";
  const busy = !!ai.running;

  return (
    <div className="flex h-full flex-col bg-panel">
      <PanelTitle>
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-3" /> Script Writer
        </span>
      </PanelTitle>
      <div className="min-h-0 flex-1 overflow-auto">
        {ai.running && (
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs">
            <span className="text-muted">{ai.running}…</span>
            <Button size="sm" variant="ghost" onClick={ai.cancel}>
              Cancel
            </Button>
          </div>
        )}
        {ai.error && (
          <div className="border-b border-border p-3">
            <Notice tone="error">{ai.error}</Notice>
          </div>
        )}

        {target && (
          <Section title={`Rewrite ${targetLabel}`}>
            <p className="mb-2 text-xs text-muted">Only this part is sent and replaced; the rest of the script is untouched.</p>
            <Textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={3} placeholder="Direction, e.g. “shorter, more tension, end on a question”" maxLength={2000} />
            <div className="mt-2 flex justify-end">
              <Button
                size="sm"
                variant="primary"
                loading={busy}
                onClick={() =>
                  ai.run(`Rewriting ${targetLabel}`, `/projects/${project.id}/script/regenerate`, { target, sectionId: section?.id, instruction })
                }
              >
                Rewrite
              </Button>
            </div>
          </Section>
        )}

        <Section
          title="Generate full script"
          actions={
            hasContent && (
              <Button size="sm" variant="ghost" onClick={() => setShowBrief(!showBrief)}>
                {showBrief ? "Hide" : "Show"}
              </Button>
            )
          }
        >
          {showBrief ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ai.run("Generating script", `/projects/${project.id}/script/generate`, brief);
              }}
            >
              <Field label="Premise">
                <Textarea value={brief.premise} onChange={(e) => setBrief({ ...brief, premise: e.target.value })} rows={4} placeholder="What happens, to whom, and why it matters." maxLength={4000} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Genre">
                  <Input value={brief.genre} onChange={(e) => setBrief({ ...brief, genre: e.target.value })} />
                </Field>
                <Field label="Tone">
                  <Input value={brief.tone} onChange={(e) => setBrief({ ...brief, tone: e.target.value })} />
                </Field>
                <Field label="Language">
                  <Input value={brief.language} onChange={(e) => setBrief({ ...brief, language: e.target.value })} />
                </Field>
                <Field label="Duration (sec)">
                  <NumberInput value={brief.targetDurationSec} min={10} max={3600} onValue={(n) => n !== null && setBrief({ ...brief, targetDurationSec: Math.round(n) })} />
                </Field>
              </div>
              <Field label="Characters (optional)">
                <Textarea value={brief.characterHints} onChange={(e) => setBrief({ ...brief, characterHints: e.target.value })} rows={2} placeholder="Names, ages, relationships…" maxLength={2000} />
              </Field>
              {hasContent && <Notice tone="warn">Replaces the current script. The current version is kept in History.</Notice>}
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="primary" loading={busy} disabled={brief.premise.trim().length < 10}>
                  Generate
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-xs text-muted">Write a new script from a premise. Replaces the current one (kept in History).</p>
          )}
        </Section>

        {!target && hasContent && (
          <div className="px-3 py-3 text-xs text-faint">Select the synopsis, cast or a section to rewrite just that part.</div>
        )}
      </div>
      <div className="border-t border-border px-3 py-1.5">
        <AssignmentHint task="script_writer" />
      </div>
    </div>
  );
}
