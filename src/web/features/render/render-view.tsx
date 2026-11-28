import { useAtomValue } from "jotai";
import { useProject, useTools } from "../../lib/queries.ts";
import { currentProjectIdAtom } from "../../state.ts";
import { Badge, Notice } from "../../ui/feedback.tsx";
import { Section, Toolbar } from "../../ui/layout.tsx";

/**
 * Render Queue. Local rendering (Remotion + FFmpeg in a worker process) is
 * Phase 4; this view reports what the machine is ready for today.
 */
export function RenderView() {
  const tools = useTools();
  const projectId = useAtomValue(currentProjectIdAtom);
  const project = useProject(projectId);
  const ffmpeg = tools.data?.find((t) => t.id === "ffmpeg");

  return (
    <div className="flex h-full flex-col">
      <Toolbar>
        <h1 className="text-sm font-semibold">Render Queue</h1>
        <Badge>Phase 4</Badge>
      </Toolbar>
      <div className="max-w-2xl">
        <Section>
          <Notice>
            Rendering is not implemented yet. When it lands, renders run locally in a background worker (Remotion renderer + FFmpeg) with a queue, progress, cancel/retry,
            presets and logs. No render ever calls an AI API or leaves this machine.
          </Notice>
        </Section>
        <Section title="Readiness">
          <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-muted">FFmpeg</dt>
            <dd>
              {tools.isPending ? "Checking…" : ffmpeg?.found ? (
                <span>
                  <Badge tone="ok">found</Badge> <span className="font-mono text-xs text-muted">{ffmpeg.version}</span>
                </span>
              ) : (
                <Badge tone="warn">not found</Badge>
              )}
            </dd>
            <dt className="text-muted">Output folder</dt>
            <dd className="font-mono text-xs break-all text-muted">{project.data ? `${project.data.path}${project.data.path.includes("\\") ? "\\" : "/"}renders` : "Open a project"}</dd>
            <dt className="text-muted">Planned output</dt>
            <dd className="text-xs text-muted">
              {project.data ? `${project.data.settings.width}×${project.data.settings.height} · ${project.data.settings.fps} fps · MP4 (H.264)` : "—"}
            </dd>
          </dl>
        </Section>
      </div>
    </div>
  );
}
