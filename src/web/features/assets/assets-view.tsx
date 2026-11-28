import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { api, errorMessage } from "../../lib/api.ts";
import { qk, useAssets, useProject, useStoryboard, useTools } from "../../lib/queries.ts";
import { formatBytes, formatRelative, titleCase } from "../../lib/utils.ts";
import { currentProjectIdAtom, viewAtom } from "../../state.ts";
import { Button } from "../../ui/button.tsx";
import { Badge, Empty, Loading, Notice, useToast } from "../../ui/feedback.tsx";
import { Select } from "../../ui/form.tsx";
import { Panel, PanelTitle, ResizeHandle, Split, Toolbar } from "../../ui/layout.tsx";
import { ASSET_KINDS, type AssetKind } from "../../../shared/domain.ts";
import type { AssetFile } from "../../../shared/api.ts";

const ACCEPT: Record<AssetKind, string> = {
  character: ".glb,.gltf,.fbx,.obj,.blend,.png,.jpg,.jpeg,.webp",
  environment: ".glb,.gltf,.fbx,.obj,.blend,.hdr,.exr,.png,.jpg,.jpeg,.webp",
  prop: ".glb,.gltf,.fbx,.obj,.blend,.png,.jpg,.jpeg,.webp",
  audio: ".wav,.mp3,.ogg,.flac,.m4a,.aac",
};

const norm = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "");

export function AssetsView() {
  const projectId = useAtomValue(currentProjectIdAtom);
  const project = useProject(projectId);
  const setView = useSetAtom(viewAtom);
  if (!projectId || project.isError)
    return (
      <Empty title="No project open" action={<Button size="sm" variant="primary" onClick={() => setView("projects")}>Open a project</Button>}>
        Assets are stored inside each project folder.
      </Empty>
    );
  if (project.isPending) return <Loading />;
  return <AssetsInner key={projectId} projectId={projectId} />;
}

function AssetsInner({ projectId }: { projectId: string }) {
  const assets = useAssets(projectId);
  const board = useStoryboard(projectId);
  const tools = useTools();
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<AssetKind>("character");

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const out: AssetFile[] = [];
      for (const f of files) {
        const form = new FormData();
        form.set("kind", kind);
        form.set("file", f);
        out.push(await api.post<AssetFile>(`/projects/${projectId}/assets`, form));
      }
      return out;
    },
    onSuccess: (files) => toast(`Imported ${files.length} file${files.length === 1 ? "" : "s"}`, "ok"),
    onError: (e) => toast(errorMessage(e), "error"),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.assets(projectId) }),
  });

  const required = useMemo(() => {
    const map = new Map<string, { kind: AssetKind; name: string; scenes: number[] }>();
    board.data?.scenes.forEach((s, i) => {
      for (const a of s.requiredAssets) {
        const key = `${a.kind}:${norm(a.name)}`;
        const e = map.get(key) ?? { kind: a.kind, name: a.name, scenes: [] };
        if (!e.scenes.includes(i + 1)) e.scenes.push(i + 1);
        map.set(key, e);
      }
    });
    return [...map.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  }, [board.data]);

  const match = (kind: AssetKind, name: string) => assets.data?.find((f) => f.kind === kind && norm(f.name) === norm(name));
  const blender = tools.data?.find((t) => t.id === "blender");
  const roblox = tools.data?.find((t) => t.id === "roblox_studio");

  return (
    <div className="flex h-full flex-col">
      <Toolbar>
        <h1 className="text-sm font-semibold">Assets</h1>
        <span className="flex-1" />
        <Select className="h-6 w-32" value={kind} onChange={(e) => setKind(e.target.value as AssetKind)}>
          {ASSET_KINDS.map((k) => (
            <option key={k} value={k}>
              {titleCase(k)}
            </option>
          ))}
        </Select>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept={ACCEPT[kind]}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) upload.mutate(files);
          }}
        />
        <Button size="sm" variant="primary" loading={upload.isPending} onClick={() => fileRef.current?.click()}>
          <Upload /> Import files
        </Button>
      </Toolbar>
      <div className="min-h-0 flex-1">
        <Split id="assets">
          <Panel id="required" defaultSize="45%" minSize={300}>
            <div className="flex h-full flex-col">
              <PanelTitle>Required by storyboard · {required.length}</PanelTitle>
              <div className="min-h-0 flex-1 overflow-auto">
                {board.isPending ? (
                  <Loading />
                ) : required.length === 0 ? (
                  <Empty title="No requirements yet">Required assets listed on storyboard scenes appear here, matched against project files by name.</Empty>
                ) : (
                  <table className="w-full text-sm">
                    <tbody>
                      {required.map((r) => {
                        const f = match(r.kind, r.name);
                        return (
                          <tr key={`${r.kind}:${r.name}`} className="border-b border-border/60">
                            <td className="w-24 px-3 py-1.5 text-xs text-muted">{titleCase(r.kind)}</td>
                            <td className="px-2 py-1.5">{r.name}</td>
                            <td className="px-2 text-2xs text-faint tabular-nums">sc {r.scenes.join(", ")}</td>
                            <td className="w-28 pr-3 text-right">{f ? <Badge tone="ok" className="max-w-28 truncate">{f.name}</Badge> : <Badge tone="warn">missing</Badge>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </Panel>
          <ResizeHandle />
          <Panel id="files" minSize={320}>
            <div className="flex h-full flex-col">
              <PanelTitle>Project files · {assets.data?.length ?? 0}</PanelTitle>
              <div className="min-h-0 flex-1 overflow-auto">
                {assets.isPending ? (
                  <Loading />
                ) : assets.isError ? (
                  <div className="p-3">
                    <Notice tone="error">{errorMessage(assets.error)}</Notice>
                  </div>
                ) : assets.data.length === 0 ? (
                  <Empty title="No asset files">Import GLB/GLTF models, textures and audio. Files are copied into the project's assets folder.</Empty>
                ) : (
                  <table className="w-full table-fixed text-sm">
                    <thead className="sticky top-0 bg-bg text-left text-2xs uppercase tracking-wide text-muted">
                      <tr className="border-b border-border">
                        <th className="w-24 px-3 py-1.5 font-medium">Kind</th>
                        <th className="px-2 py-1.5 font-medium">File</th>
                        <th className="w-20 px-2 py-1.5 text-right font-medium">Size</th>
                        <th className="w-24 px-3 py-1.5 font-medium">Modified</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets.data.map((f) => (
                        <tr key={f.relPath} className="border-b border-border/60">
                          <td className="px-3 py-1.5 text-xs text-muted">{titleCase(f.kind)}</td>
                          <td className="truncate px-2" title={f.relPath}>
                            {f.name}
                          </td>
                          <td className="px-2 text-right text-xs text-muted tabular-nums">{formatBytes(f.size)}</td>
                          <td className="px-3 text-xs text-muted">{formatRelative(f.modifiedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="flex flex-col gap-1.5 border-t border-border p-3 text-xs text-muted">
                <div>
                  <span className="font-medium text-fg">Blender</span>{" "}
                  {blender?.found ? `detected (${blender.version ?? "unknown version"}). Automated processing arrives in Phase 3.` : "not detected. Blender automation arrives in Phase 3."}
                </div>
                <div>
                  <span className="font-medium text-fg">Roblox Studio</span> {roblox?.found ? "detected." : "not detected."} Only meshes you export from Studio (FBX/OBJ) can be imported;
                  scripts, physics, terrain and packages do not transfer.
                </div>
              </div>
            </div>
          </Panel>
        </Split>
      </div>
    </div>
  );
}
