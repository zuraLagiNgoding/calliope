import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom, useSetAtom } from "jotai";
import { Archive, ArchiveRestore, Copy, FolderInput, FolderOpen, MoreHorizontal, Play, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useProjects, type ProjectListItem } from "../../lib/queries.ts";
import { cn, formatRelative } from "../../lib/utils.ts";
import { currentProjectIdAtom, viewAtom } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Empty, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Input } from "../../ui/form.tsx";
import { Panel, PanelTitle, ResizeHandle, Segmented, Split, Toolbar } from "../../ui/layout.tsx";
import { Menu } from "../../ui/menu.tsx";
import { DEFAULT_PROJECT, ProjectForm, type ProjectFormValue } from "./project-form.tsx";
import type { ProjectInfo } from "../../../shared/domain.ts";

type Filter = "active" | "archived" | "all";

export function ProjectsView() {
  const projects = useProjects();
  const qc = useQueryClient();
  const toast = useToast();
  const [currentId, setCurrentId] = useAtom(currentProjectIdAtom);
  const setView = useSetAtom(viewAtom);
  const [filter, setFilter] = useState<Filter>("active");
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<{ mode: "new" } | { mode: "edit"; id: string } | { mode: "import" } | null>(null);
  const [importPath, setImportPath] = useState("");

  const refresh = () => qc.invalidateQueries({ queryKey: qk.projects });
  const onError = (e: unknown) => toast(errorMessage(e), "error");

  const open = useMutation({
    mutationFn: (id: string) => api.post<ProjectInfo>(`/projects/${id}/open`),
    onSuccess: (p) => {
      setCurrentId(p.id);
      qc.setQueryData(qk.project(p.id), p);
      setView("production");
      void refresh();
    },
    onError,
  });
  const create = useMutation({
    mutationFn: (v: ProjectFormValue) => api.post<ProjectInfo>("/projects", v),
    onSuccess: (p) => {
      toast(`Created ${p.name}`, "ok");
      setPanel(null);
      open.mutate(p.id);
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, v }: { id: string; v: ProjectFormValue }) => api.patch<ProjectInfo>(`/projects/${id}`, v),
    onSuccess: (p) => {
      qc.setQueryData(qk.project(p.id), p);
      toast("Project settings saved", "ok");
      void refresh();
    },
    onError,
  });
  const action = useMutation({
    mutationFn: async ({ id, kind }: { id: string; kind: "duplicate" | "archive" | "unarchive" | "reveal" | "forget" }) => {
      if (kind === "duplicate") return api.post(`/projects/${id}/duplicate`);
      if (kind === "archive" || kind === "unarchive") return api.post(`/projects/${id}/archive`, { archived: kind === "archive" });
      if (kind === "reveal") return api.post(`/projects/${id}/reveal`);
      return api.delete(`/projects/${id}`);
    },
    onSuccess: (_d, { id, kind }) => {
      if (kind === "forget" && id === currentId) setCurrentId(null);
      if (kind === "forget" && panel?.mode === "edit" && panel.id === id) setPanel(null);
      if (kind === "duplicate") toast("Project duplicated", "ok");
      void refresh();
    },
    onError,
  });
  const importMut = useMutation({
    mutationFn: (path: string) => api.post<ProjectInfo>("/projects/import", { path }),
    onSuccess: (p) => {
      toast(`Imported ${p.name}`, "ok");
      setImportPath("");
      setPanel({ mode: "edit", id: p.id });
      void refresh();
    },
    onError,
  });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (projects.data ?? []).filter((p) => {
      if ("missing" in p) return filter !== "archived";
      if (filter !== "all" && p.status !== filter) return false;
      return !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    });
  }, [projects.data, filter, query]);

  const editing = panel?.mode === "edit" ? (projects.data ?? []).find((p) => p.id === panel.id) : undefined;

  return (
    <Split id="projects">
      <Panel id="list" minSize={420}>
        <div className="flex h-full flex-col">
          <Toolbar>
            <h1 className="text-sm font-semibold">Projects</h1>
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: "active", label: "Active" },
                { value: "archived", label: "Archived" },
                { value: "all", label: "All" },
              ]}
            />
            <Input className="h-6 w-48" placeholder="Filter…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <span className="flex-1" />
            <Button size="sm" variant="ghost" onClick={() => setPanel({ mode: "import" })}>
              <FolderInput /> Open folder
            </Button>
            <Button size="sm" variant="primary" onClick={() => setPanel({ mode: "new" })}>
              <Plus /> New project
            </Button>
          </Toolbar>

          <div className="min-h-0 flex-1 overflow-auto">
            {projects.isPending ? (
              <Loading />
            ) : projects.isError ? (
              <div className="p-3">
                <Notice tone="error">{errorMessage(projects.error)}</Notice>
              </div>
            ) : rows.length === 0 ? (
              <Empty
                title={filter === "archived" ? "No archived projects" : "No projects yet"}
                action={
                  filter !== "archived" && (
                    <Button size="sm" variant="primary" onClick={() => setPanel({ mode: "new" })}>
                      <Plus /> New project
                    </Button>
                  )
                }
              >
                Each project is a self-contained folder holding its script, storyboard, assets and renders.
              </Empty>
            ) : (
              <table className="w-full table-fixed text-sm">
                <thead className="sticky top-0 bg-bg text-left text-2xs uppercase tracking-wide text-muted">
                  <tr className="border-b border-border">
                    <th className="w-[34%] px-3 py-1.5 font-medium">Name</th>
                    <th className="w-24 px-2 py-1.5 font-medium">Format</th>
                    <th className="w-24 px-2 py-1.5 font-medium">Opened</th>
                    <th className="px-2 py-1.5 font-medium">Location</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <ProjectRow
                      key={p.id}
                      p={p}
                      current={p.id === currentId}
                      selected={panel?.mode === "edit" && panel.id === p.id}
                      onSelect={() => setPanel({ mode: "edit", id: p.id })}
                      onOpen={() => open.mutate(p.id)}
                      onAction={(kind) => action.mutate({ id: p.id, kind })}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </Panel>
      {panel && (
        <>
          <ResizeHandle />
          <Panel id="detail" defaultSize={340} minSize={280} maxSize={560} groupResizeBehavior="preserve-pixel-size">
            <div className="flex h-full flex-col bg-panel">
              {panel.mode === "new" && (
                <>
                  <PanelTitle>New project</PanelTitle>
                  <div className="overflow-auto p-3">
                    <ProjectForm initial={DEFAULT_PROJECT} submitLabel="Create project" pending={create.isPending} onSubmit={(v) => create.mutate(v)} onCancel={() => setPanel(null)} />
                  </div>
                </>
              )}
              {panel.mode === "import" && (
                <>
                  <PanelTitle>Open project folder</PanelTitle>
                  <form
                    className="flex flex-col gap-2 p-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (importPath.trim()) importMut.mutate(importPath.trim());
                    }}
                  >
                    <p className="text-xs text-muted">Paste the path of a folder that contains a project.json, e.g. a project copied from another machine.</p>
                    <Input autoFocus value={importPath} onChange={(e) => setImportPath(e.target.value)} placeholder="D:\Stories\harbor-light" />
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" onClick={() => setPanel(null)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" loading={importMut.isPending} disabled={!importPath.trim()}>
                        Open
                      </Button>
                    </div>
                  </form>
                </>
              )}
              {panel.mode === "edit" && editing && "missing" in editing && (
                <>
                  <PanelTitle>Missing project</PanelTitle>
                  <div className="flex flex-col gap-2 p-3">
                    <Notice tone="warn">The folder {editing.path} no longer contains a project.json. It may have been moved or deleted.</Notice>
                    <Button variant="danger" onClick={() => action.mutate({ id: editing.id, kind: "forget" })}>
                      <Trash2 /> Remove from list
                    </Button>
                  </div>
                </>
              )}
              {panel.mode === "edit" && editing && !("missing" in editing) && (
                <>
                  <PanelTitle
                    actions={
                      <Button size="sm" variant="primary" onClick={() => open.mutate(editing.id)} loading={open.isPending}>
                        <Play /> Open
                      </Button>
                    }
                  >
                    Project settings
                  </PanelTitle>
                  <div className="overflow-auto p-3">
                    <ProjectForm
                      key={`${editing.id}:${editing.updatedAt}`}
                      initial={{ name: editing.name, description: editing.description, settings: editing.settings }}
                      submitLabel="Save"
                      pending={update.isPending}
                      onSubmit={(v) => update.mutate({ id: editing.id, v })}
                    />
                    <dl className="mt-4 grid grid-cols-[80px_1fr] gap-x-2 gap-y-1 border-t border-border pt-3 text-xs">
                      <dt className="text-muted">Folder</dt>
                      <dd className="break-all font-mono text-2xs">{editing.path}</dd>
                      <dt className="text-muted">Created</dt>
                      <dd>{new Date(editing.createdAt).toLocaleString()}</dd>
                      <dt className="text-muted">Modified</dt>
                      <dd>{new Date(editing.updatedAt).toLocaleString()}</dd>
                    </dl>
                  </div>
                </>
              )}
            </div>
          </Panel>
        </>
      )}
    </Split>
  );
}

function ProjectRow({
  p,
  current,
  selected,
  onSelect,
  onOpen,
  onAction,
}: {
  p: ProjectListItem;
  current: boolean;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  onAction: (k: "duplicate" | "archive" | "unarchive" | "reveal" | "forget") => void;
}) {
  if ("missing" in p) {
    return (
      <tr className={cn("border-b border-border/60 text-muted", selected && "bg-raised")} onClick={onSelect}>
        <td className="px-3 py-1.5">
          <Badge tone="warn">missing</Badge>
        </td>
        <td colSpan={2} />
        <td className="truncate px-2 font-mono text-2xs">{p.path}</td>
        <td />
      </tr>
    );
  }
  return (
    <tr
      className={cn("group cursor-default border-b border-border/60 hover:bg-raised/60", selected && "bg-raised")}
      onClick={onSelect}
      onDoubleClick={onOpen}
    >
      <td className="px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-medium">{p.name}</span>
          {current && <Badge tone="accent">open</Badge>}
          {p.status === "archived" && <Badge>archived</Badge>}
        </div>
        {p.description && <div className="truncate text-xs text-muted">{p.description}</div>}
      </td>
      <td className="px-2 text-xs text-muted tabular-nums">
        {p.settings.width}×{p.settings.height}
        <div className="text-2xs text-faint">
          {p.settings.aspectRatio} · {p.settings.fps} fps
        </div>
      </td>
      <td className="px-2 text-xs text-muted">{formatRelative(p.lastOpenedAt)}</td>
      <td className="truncate px-2 font-mono text-2xs text-faint" title={p.path}>
        {p.path}
      </td>
      <td className="pr-2 text-right" onClick={(e) => e.stopPropagation()}>
        <Menu
          trigger={
            <Button size="icon" variant="ghost" aria-label="Project actions">
              <MoreHorizontal />
            </Button>
          }
          items={[
            { label: "Open", icon: <Play />, onSelect: onOpen },
            { label: "Duplicate", icon: <Copy />, onSelect: () => onAction("duplicate") },
            { label: "Show in folder", icon: <FolderOpen />, onSelect: () => onAction("reveal") },
            p.status === "archived"
              ? { label: "Unarchive", icon: <ArchiveRestore />, onSelect: () => onAction("unarchive") }
              : { label: "Archive", icon: <Archive />, onSelect: () => onAction("archive") },
            "separator",
            { label: "Remove from list", icon: <Trash2 />, danger: true, onSelect: () => onAction("forget") },
          ]}
        />
      </td>
    </tr>
  );
}
