import { useAtom } from "jotai";
import { ArrowDown, ArrowUp, Copy, MoreHorizontal, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn, moveItem, titleCase } from "../../lib/utils.ts";
import { sceneSelectionAtom } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Empty, Notice } from "../../ui/feedback.tsx";
import { Field, Input, NumberInput, Select, Textarea } from "../../ui/form.tsx";
import { Panel, PanelTitle, ResizeHandle, Section, Split, Toolbar } from "../../ui/layout.tsx";
import { Menu } from "../../ui/menu.tsx";
import { AssignmentHint, useAiRun } from "./ai.tsx";
import { ShotDiagram } from "./shot-diagram.tsx";
import {
  ASSET_KINDS,
  CAMERA_ANGLES,
  CAMERA_MOVEMENTS,
  LIGHTING_PRESETS,
  SOUND_KINDS,
  formatDuration,
  newId,
  storyboardDuration,
  type ProjectInfo,
  type Scene,
  type Script,
  type Storyboard,
} from "../../../shared/domain.ts";

type Props = {
  project: ProjectInfo;
  script: Script;
  board: Storyboard;
  update: (fn: (b: Storyboard) => Storyboard) => void;
  flush: () => Promise<void>;
  replace: (b: Storyboard) => void;
};

export function blankScene(): Scene {
  return {
    id: newId("sc"),
    title: "New scene",
    summary: "",
    sourceSectionId: null,
    durationSec: 4,
    environment: { name: "", description: "" },
    characters: [],
    actions: [],
    camera: { angle: "wide", movement: "static", notes: "" },
    lighting: { preset: "day_exterior", notes: "" },
    dialogue: [],
    sound: [],
    requiredAssets: [],
    notes: "",
  };
}

export function StoryboardWorkspace(props: Props) {
  const { board, update } = props;
  const [selId, setSel] = useAtom(sceneSelectionAtom);
  const selected = board.scenes.find((s) => s.id === selId) ?? board.scenes[0];
  const aspect = props.project.settings.width / props.project.settings.height;
  const ai = useAiRun<Storyboard>(props.flush, props.replace);
  const [instruction, setInstruction] = useState("");

  const setScene = (id: string, fn: (s: Scene) => Scene) => update((b) => ({ ...b, scenes: b.scenes.map((s) => (s.id === id ? fn(s) : s)) }));
  const ops = {
    add: (after?: number) => {
      const sc = blankScene();
      update((b) => {
        const scenes = b.scenes.slice();
        scenes.splice(after === undefined ? scenes.length : after + 1, 0, sc);
        return { ...b, scenes };
      });
      setSel(sc.id);
    },
    move: (i: number, to: number) => update((b) => ({ ...b, scenes: moveItem(b.scenes, i, to) })),
    duplicate: (i: number) => {
      const copy = { ...structuredClone(board.scenes[i]!), id: newId("sc") };
      copy.title = `${copy.title} (copy)`;
      update((b) => {
        const scenes = b.scenes.slice();
        scenes.splice(i + 1, 0, copy);
        return { ...b, scenes };
      });
      setSel(copy.id);
    },
    remove: (id: string) => update((b) => ({ ...b, scenes: b.scenes.filter((s) => s.id !== id) })),
  };

  return (
    <Split id="storyboard" orientation="vertical">
      <Panel id="main" minSize={240}>
        <Split id="storyboard-h">
          <Panel id="scenes" defaultSize={240} minSize={180} maxSize={420} groupResizeBehavior="preserve-pixel-size">
            <SceneList {...props} selectedId={selected?.id} setSel={setSel} ops={ops} />
          </Panel>
          <ResizeHandle />
          <Panel id="grid" minSize={320}>
            <div className="flex h-full flex-col">
              <Toolbar className="gap-1.5">
                <Input
                  className="h-6 min-w-0 flex-1"
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  placeholder="Optional direction for the breakdown, e.g. “mostly close-ups, max 8 scenes”"
                  maxLength={2000}
                />
                <Button
                  size="sm"
                  variant="primary"
                  loading={ai.running === "Generating storyboard"}
                  disabled={!!ai.running || props.script.sections.length === 0}
                  title={props.script.sections.length === 0 ? "The script has no sections yet" : undefined}
                  onClick={() => ai.run("Generating storyboard", `/projects/${props.project.id}/storyboard/generate`, { instruction })}
                >
                  <Sparkles /> {board.scenes.length ? "Regenerate from script" : "Generate from script"}
                </Button>
                {ai.running && (
                  <Button size="sm" variant="ghost" onClick={ai.cancel}>
                    Cancel
                  </Button>
                )}
              </Toolbar>
              {ai.error && (
                <div className="border-b border-border px-3 py-2">
                  <Notice tone="error">{ai.error}</Notice>
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-auto p-3">
                {board.scenes.length === 0 ? (
                  <Empty
                    title="No scenes"
                    action={
                      <Button size="sm" onClick={() => ops.add()}>
                        <Plus /> Add scene manually
                      </Button>
                    }
                  >
                    Generate a breakdown from the script, or add scenes by hand. Each scene carries camera, lighting, cast and asset requirements for the 3D stage.
                  </Empty>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
                    {board.scenes.map((s, i) => (
                      <button
                        key={s.id}
                        onClick={() => setSel(s.id)}
                        className={cn(
                          "group flex flex-col gap-1 rounded-[var(--radius)] p-1 text-left outline-1 -outline-offset-1",
                          s.id === selected?.id ? "outline outline-accent" : "outline-transparent hover:outline hover:outline-border-strong",
                        )}
                      >
                        <div className="overflow-hidden rounded-[var(--radius-sm)] border border-border">
                          <ShotDiagram scene={s} aspect={aspect} />
                        </div>
                        <div className="flex items-baseline gap-1.5 px-0.5">
                          <span className="text-2xs text-faint tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                          <span className="min-w-0 flex-1 truncate text-xs font-medium">{s.title}</span>
                          <span className="text-2xs text-faint tabular-nums">{s.durationSec}s</span>
                        </div>
                        <div className="truncate px-0.5 text-2xs text-muted">
                          {titleCase(s.camera.angle)} · {titleCase(s.camera.movement)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Panel>
          <ResizeHandle />
          <Panel id="props" defaultSize={340} minSize={280} maxSize={560} groupResizeBehavior="preserve-pixel-size">
            {selected ? (
              <SceneProperties key={selected.id} {...props} scene={selected} setScene={(fn) => setScene(selected.id, fn)} />
            ) : (
              <div className="h-full bg-panel">
                <PanelTitle>Scene</PanelTitle>
                <Empty title="No scene selected" />
              </div>
            )}
          </Panel>
        </Split>
      </Panel>
      <ResizeHandle vertical />
      <Panel id="timeline" defaultSize={64} minSize={48} maxSize={200} groupResizeBehavior="preserve-pixel-size">
        <SceneTimeline board={board} selectedId={selected?.id} setSel={setSel} />
      </Panel>
    </Split>
  );
}

// ---------------------------------------------------------------- list

function SceneList({
  board,
  selectedId,
  setSel,
  ops,
}: Props & {
  selectedId: string | undefined;
  setSel: (id: string) => void;
  ops: { add: (after?: number) => void; move: (i: number, to: number) => void; duplicate: (i: number) => void; remove: (id: string) => void };
}) {
  return (
    <div className="flex h-full flex-col bg-panel">
      <PanelTitle
        actions={
          <Button size="icon" variant="ghost" aria-label="Add scene" onClick={() => ops.add()}>
            <Plus />
          </Button>
        }
      >
        Scenes · {board.scenes.length} · {formatDuration(storyboardDuration(board))}
      </PanelTitle>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {board.scenes.map((s, i) => (
          <div key={s.id} className={cn("group flex items-center hover:bg-raised", s.id === selectedId && "bg-raised")}>
            <button onClick={() => setSel(s.id)} className={cn("flex h-7 min-w-0 flex-1 items-center gap-2 pl-3 text-left text-sm", s.id === selectedId ? "text-fg" : "text-muted")}>
              <span className="w-5 shrink-0 text-right text-2xs text-faint tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <span className="truncate">{s.title}</span>
            </button>
            <span className="pr-1 text-2xs text-faint tabular-nums group-hover:hidden">{s.durationSec}s</span>
            <div className="hidden pr-1 group-hover:block">
              <Menu
                trigger={
                  <Button size="icon" variant="ghost" className="size-5" aria-label="Scene actions">
                    <MoreHorizontal />
                  </Button>
                }
                items={[
                  { label: "Move up", icon: <ArrowUp />, disabled: i === 0, onSelect: () => ops.move(i, i - 1) },
                  { label: "Move down", icon: <ArrowDown />, disabled: i === board.scenes.length - 1, onSelect: () => ops.move(i, i + 1) },
                  { label: "Duplicate", icon: <Copy />, onSelect: () => ops.duplicate(i) },
                  { label: "Insert scene after", icon: <Plus />, onSelect: () => ops.add(i) },
                  "separator",
                  { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => ops.remove(s.id) },
                ]}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SceneTimeline({ board, selectedId, setSel }: { board: Storyboard; selectedId: string | undefined; setSel: (id: string) => void }) {
  const total = storyboardDuration(board);
  if (!board.scenes.length) return <div className="h-full bg-panel" />;
  const ticks = Math.max(1, Math.ceil(total / 10));
  return (
    <div className="flex h-full flex-col bg-panel">
      <div className="h-4 shrink-0 border-b border-border px-1.5 text-2xs text-faint">
        {/* Same horizontal padding as the track so ticks line up with scene boundaries. */}
        <div className="relative h-full">
          {Array.from({ length: ticks + 1 }, (_, i) => i * 10)
            .filter((t) => t < total)
            .map((t) => (
              <span key={t} className="absolute top-0 border-l border-border pl-1 tabular-nums" style={{ left: `${(t / total) * 100}%` }}>
                {formatDuration(t)}
              </span>
            ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 gap-px p-1.5">
        {board.scenes.map((s, i) => (
          <button
            key={s.id}
            onClick={() => setSel(s.id)}
            title={`${s.title} · ${s.durationSec}s`}
            className={cn(
              "min-w-1 overflow-hidden rounded-[var(--radius-sm)] border px-1 text-left text-2xs",
              s.id === selectedId ? "border-accent bg-accent/15 text-fg" : "border-border bg-raised text-muted hover:border-border-strong",
            )}
            style={{ flexGrow: s.durationSec, flexBasis: 0 }}
          >
            <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span> <span className="truncate">{s.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- properties

function ListRows<T>({
  items,
  onChange,
  render,
  blank,
  addLabel,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T, set: (patch: Partial<T>) => void) => ReactNode;
  blank: () => T;
  addLabel: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      {items.map((it, i) => (
        <div key={i} className="group flex items-start gap-1">
          <div className="min-w-0 flex-1">{render(it, (patch) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x))))}</div>
          <Button size="icon" variant="ghost" aria-label="Remove" className="opacity-50 group-hover:opacity-100" onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange([...items, blank()])}>
        <Plus /> {addLabel}
      </Button>
    </div>
  );
}

function SceneProperties({ project, script, board, scene, setScene, flush, replace }: Props & { scene: Scene; setScene: (fn: (s: Scene) => Scene) => void }) {
  const ai = useAiRun<Storyboard>(flush, replace);
  const [instruction, setInstruction] = useState("");
  const set = (patch: Partial<Scene>) => setScene((s) => ({ ...s, ...patch }));
  const index = board.scenes.findIndex((s) => s.id === scene.id);
  const castIds = new Set(script.characters.map((c) => c.id));
  const unknown = [...new Set([...scene.characters, ...scene.dialogue.map((d) => d.characterId), ...scene.actions.map((a) => a.characterId)])].filter(
    (c): c is string => !!c && !castIds.has(c),
  );
  const source = script.sections.find((s) => s.id === scene.sourceSectionId);

  const CharSelect = ({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) => (
    <Select className="w-32 shrink-0" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">—</option>
      {script.characters.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
      {value && !castIds.has(value) && <option value={value}>{value} (unknown)</option>}
    </Select>
  );

  return (
    <div className="flex h-full flex-col bg-panel">
      <PanelTitle>Scene {String(index + 1).padStart(2, "0")}</PanelTitle>
      <div className="min-h-0 flex-1 overflow-auto">
        <Section title="Regenerate this scene">
          <Textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={2} placeholder="Direction, e.g. “tighter framing, night”" maxLength={2000} />
          <div className="mt-2 flex items-center justify-between gap-2">
            <AssignmentHint task="storyboard_planner" />
            <div className="flex gap-1">
              {ai.running && (
                <Button size="sm" variant="ghost" onClick={ai.cancel}>
                  Cancel
                </Button>
              )}
              <Button size="sm" variant="primary" loading={!!ai.running} onClick={() => ai.run("Regenerating scene", `/projects/${project.id}/storyboard/scenes/${scene.id}/regenerate`, { instruction })}>
                Regenerate
              </Button>
            </div>
          </div>
          {ai.error && (
            <Notice tone="error" className="mt-2">
              {ai.error}
            </Notice>
          )}
        </Section>

        {unknown.length > 0 && (
          <div className="border-b border-border px-3 py-2">
            <Notice tone="warn">References characters not in the cast: {unknown.join(", ")}</Notice>
          </div>
        )}

        <Section title="Shot">
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[1fr_80px] gap-2">
              <Field label="Title">
                <Input value={scene.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} />
              </Field>
              <Field label="Duration (s)">
                <NumberInput value={scene.durationSec} min={0.5} max={600} step={0.5} onValue={(n) => n !== null && set({ durationSec: n })} />
              </Field>
            </div>
            <Field label="Summary">
              <Textarea value={scene.summary} onChange={(e) => set({ summary: e.target.value })} rows={2} maxLength={2000} />
            </Field>
            <Field label="Source section">
              <Select value={scene.sourceSectionId ?? ""} onChange={(e) => set({ sourceSectionId: e.target.value || null })}>
                <option value="">None</option>
                {script.sections.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {i + 1}. {s.heading}
                  </option>
                ))}
                {scene.sourceSectionId && !source && <option value={scene.sourceSectionId}>(deleted section)</option>}
              </Select>
            </Field>
          </div>
        </Section>

        <Section title="Camera & lighting">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Angle">
              <Select value={scene.camera.angle} onChange={(e) => set({ camera: { ...scene.camera, angle: e.target.value as Scene["camera"]["angle"] } })}>
                {CAMERA_ANGLES.map((a) => (
                  <option key={a} value={a}>
                    {titleCase(a)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Movement">
              <Select value={scene.camera.movement} onChange={(e) => set({ camera: { ...scene.camera, movement: e.target.value as Scene["camera"]["movement"] } })}>
                {CAMERA_MOVEMENTS.map((a) => (
                  <option key={a} value={a}>
                    {titleCase(a)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Camera notes" className="col-span-2">
              <Input value={scene.camera.notes} onChange={(e) => set({ camera: { ...scene.camera, notes: e.target.value } })} maxLength={500} />
            </Field>
            <Field label="Lighting">
              <Select value={scene.lighting.preset} onChange={(e) => set({ lighting: { ...scene.lighting, preset: e.target.value as Scene["lighting"]["preset"] } })}>
                {LIGHTING_PRESETS.map((a) => (
                  <option key={a} value={a}>
                    {titleCase(a)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Lighting notes">
              <Input value={scene.lighting.notes} onChange={(e) => set({ lighting: { ...scene.lighting, notes: e.target.value } })} maxLength={500} />
            </Field>
          </div>
        </Section>

        <Section title="Environment">
          <div className="flex flex-col gap-2">
            <Input value={scene.environment.name} placeholder="Name, e.g. Lighthouse lantern room" onChange={(e) => set({ environment: { ...scene.environment, name: e.target.value } })} maxLength={200} />
            <Textarea value={scene.environment.description} rows={2} placeholder="Description" onChange={(e) => set({ environment: { ...scene.environment, description: e.target.value } })} maxLength={2000} />
          </div>
        </Section>

        <Section title="Characters">
          {script.characters.length === 0 ? (
            <p className="text-xs text-faint">The script has no cast yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {script.characters.map((c) => {
                const on = scene.characters.includes(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => set({ characters: on ? scene.characters.filter((x) => x !== c.id) : [...scene.characters, c.id] })}
                    className={cn("h-6 rounded-[var(--radius)] border px-2 text-xs", on ? "border-accent/60 bg-accent/10 text-fg" : "border-border text-muted hover:text-fg")}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          )}
        </Section>

        <Section title="Actions">
          <ListRows
            items={scene.actions}
            onChange={(actions) => set({ actions })}
            blank={() => ({ characterId: scene.characters[0] ?? null, description: "…" })}
            addLabel="Add action"
            render={(a, setA) => (
              <div className="flex gap-1">
                <CharSelect value={a.characterId} onChange={(characterId) => setA({ characterId })} />
                <Input value={a.description} onChange={(e) => setA({ description: e.target.value })} maxLength={1000} />
              </div>
            )}
          />
        </Section>

        <Section
          title="Dialogue"
          actions={
            source &&
            source.dialogue.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => set({ dialogue: source.dialogue.map((d) => ({ characterId: d.characterId, line: d.line })) })} title="Copy dialogue from the source script section">
                Copy from script
              </Button>
            )
          }
        >
          <ListRows
            items={scene.dialogue}
            onChange={(dialogue) => set({ dialogue })}
            blank={() => ({ characterId: scene.characters[0] ?? null, line: "…" })}
            addLabel="Add line"
            render={(d, setD) => (
              <div className="flex gap-1">
                <CharSelect value={d.characterId} onChange={(characterId) => setD({ characterId })} />
                <Textarea className="min-h-7 py-1" rows={1} value={d.line} onChange={(e) => setD({ line: e.target.value })} maxLength={2000} />
              </div>
            )}
          />
        </Section>

        <Section title="Sound">
          <ListRows
            items={scene.sound}
            onChange={(sound) => set({ sound })}
            blank={() => ({ kind: "sfx" as const, description: "…" })}
            addLabel="Add cue"
            render={(c, setC) => (
              <div className="flex gap-1">
                <Select className="w-28 shrink-0" value={c.kind} onChange={(e) => setC({ kind: e.target.value as (typeof SOUND_KINDS)[number] })}>
                  {SOUND_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {titleCase(k)}
                    </option>
                  ))}
                </Select>
                <Input value={c.description} onChange={(e) => setC({ description: e.target.value })} maxLength={500} />
              </div>
            )}
          />
        </Section>

        <Section title="Required assets">
          <ListRows
            items={scene.requiredAssets}
            onChange={(requiredAssets) => set({ requiredAssets })}
            blank={() => ({ kind: "prop" as const, name: "…", notes: "" })}
            addLabel="Add asset"
            render={(a, setA) => (
              <div className="flex gap-1">
                <Select className="w-28 shrink-0" value={a.kind} onChange={(e) => setA({ kind: e.target.value as (typeof ASSET_KINDS)[number] })}>
                  {ASSET_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {titleCase(k)}
                    </option>
                  ))}
                </Select>
                <Input value={a.name} onChange={(e) => setA({ name: e.target.value })} maxLength={200} />
              </div>
            )}
          />
        </Section>

        <Section title="Notes" className="border-b-0">
          <Textarea value={scene.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} maxLength={2000} />
          <div className="mt-2 font-mono text-2xs text-faint">{scene.id}</div>
        </Section>
      </div>
    </div>
  );
}

