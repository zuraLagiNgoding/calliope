import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { AlertCircle, Check, History, Loader2 } from "lucide-react";
import { api, errorMessage } from "../../lib/api.ts";
import { useHistory, useProject, useScript, useStoryboard } from "../../lib/queries.ts";
import { useDocDraft, type SaveState } from "../../lib/use-doc-draft.ts";
import { formatRelative } from "../../lib/utils.ts";
import { currentProjectIdAtom, productionModeAtom, viewAtom, type ProductionMode } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Empty, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Segmented, Toolbar } from "../../ui/layout.tsx";
import { Menu } from "../../ui/menu.tsx";
import { ScriptWorkspace } from "./script-workspace.tsx";
import { StoryboardWorkspace } from "./storyboard-workspace.tsx";
import type { ProjectInfo, Script, Storyboard } from "../../../shared/domain.ts";
import { useState } from "react";

export function ProductionView() {
  const projectId = useAtomValue(currentProjectIdAtom);
  const project = useProject(projectId);
  const setView = useSetAtom(viewAtom);

  if (!projectId)
    return (
      <Empty title="No project open" action={<Button size="sm" variant="primary" onClick={() => setView("projects")}>Open a project</Button>}>
        Production works on one project at a time.
      </Empty>
    );
  if (project.isPending) return <Loading />;
  if (project.isError)
    return (
      <div className="p-4">
        <Notice tone="error">{errorMessage(project.error)}</Notice>
        <Button size="sm" className="mt-2" onClick={() => setView("projects")}>
          Go to Projects
        </Button>
      </div>
    );
  return <ProductionInner key={project.data.id} project={project.data} />;
}

function ProductionInner({ project }: { project: ProjectInfo }) {
  const mode = useAtomValue(productionModeAtom);
  const script = useScript(project.id);
  const board = useStoryboard(project.id);
  if (script.isPending || board.isPending) return <Loading />;
  if (script.isError || board.isError)
    return (
      <div className="p-4">
        <Notice tone="error">{errorMessage(script.error ?? board.error)}</Notice>
      </div>
    );
  return mode === "script" ? <ScriptMode project={project} server={script.data} /> : <StoryboardMode project={project} server={board.data} script={script.data} />;
}

function ScriptMode({ project, server }: { project: ProjectInfo; server: Script }) {
  const doc = useDocDraft(project.id, "script", server);
  if (!doc.draft) return <Loading />;
  return (
    <div className="flex h-full flex-col">
      <ProductionToolbar project={project} kind="script" state={doc.state} error={doc.error} flush={doc.flush} onRestore={(d) => doc.replace(d as Script)} />
      <div className="min-h-0 flex-1">
        <ScriptWorkspace project={project} script={doc.draft} update={doc.update} flush={doc.flush} replace={doc.replace} />
      </div>
    </div>
  );
}

function StoryboardMode({ project, server, script }: { project: ProjectInfo; server: Storyboard; script: Script }) {
  const doc = useDocDraft(project.id, "storyboard", server);
  if (!doc.draft) return <Loading />;
  return (
    <div className="flex h-full flex-col">
      <ProductionToolbar project={project} kind="storyboard" state={doc.state} error={doc.error} flush={doc.flush} onRestore={(d) => doc.replace(d as Storyboard)} />
      <div className="min-h-0 flex-1">
        <StoryboardWorkspace project={project} script={script} board={doc.draft} update={doc.update} flush={doc.flush} replace={doc.replace} />
      </div>
    </div>
  );
}

function ProductionToolbar({
  project,
  kind,
  state,
  error,
  flush,
  onRestore,
}: {
  project: ProjectInfo;
  kind: "script" | "storyboard";
  state: SaveState;
  error: string | null;
  flush: () => Promise<void>;
  onRestore: (doc: Script | Storyboard) => void;
}) {
  const [mode, setMode] = useAtom(productionModeAtom);
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = useHistory(project.id, kind, historyOpen);
  const toast = useToast();

  const restore = async (entryId: string) => {
    try {
      await flush().catch(() => undefined);
      const doc = await api.post<Script | Storyboard>(`/projects/${project.id}/history/${kind}/${entryId}/restore`);
      onRestore(doc);
      toast("Version restored. The replaced version was kept in History.", "ok");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <Toolbar>
      <span className="max-w-64 truncate text-sm font-semibold">{project.name}</span>
      {project.status === "archived" && <Badge>archived</Badge>}
      <Segmented<ProductionMode>
        value={mode}
        onChange={(m) => {
          void flush().catch(() => undefined);
          setMode(m);
        }}
        options={[
          { value: "script", label: "Script" },
          { value: "storyboard", label: "Storyboard" },
        ]}
      />
      <span className="flex-1" />
      <SaveIndicator state={state} error={error} />
      <div onPointerDown={() => setHistoryOpen(true)}>
        <Menu
          trigger={
            <Button size="sm" variant="ghost">
              <History /> History
            </Button>
          }
          items={
            history.isPending
              ? [{ label: "Loading…", disabled: true, onSelect: () => undefined }]
              : !history.data?.length
                ? [{ label: "No saved versions yet", disabled: true, onSelect: () => undefined }]
                : history.data.slice(0, 20).map((h) => ({
                    label: `${formatRelative(h.createdAt)} — ${h.reason || "snapshot"}`,
                    onSelect: () => void restore(h.id),
                  }))
          }
        />
      </div>
    </Toolbar>
  );
}

function SaveIndicator({ state, error }: { state: SaveState; error: string | null }) {
  if (state === "error")
    return (
      <span className="inline-flex max-w-96 items-center gap-1 truncate text-xs text-danger" title={error ?? ""}>
        <AlertCircle className="size-3.5 shrink-0" /> {error ?? "Save failed"}
      </span>
    );
  if (state === "saving" || state === "pending")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted">
        <Loader2 className="size-3 animate-spin" /> Saving
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-faint">
      <Check className="size-3" /> Saved
    </span>
  );
}
