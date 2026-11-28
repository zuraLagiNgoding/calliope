import { useAtom, useAtomValue } from "jotai";
import { Boxes, Clapperboard, FolderOpen, ListVideo, Moon, Settings, Sun } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { cn } from "./lib/utils.ts";
import { useProject } from "./lib/queries.ts";
import { currentProjectIdAtom, themeAtom, viewAtom, type View } from "./state.ts";
import { Toasts } from "./ui/feedback.tsx";
import { Tooltip, TooltipProvider } from "./ui/menu.tsx";
import { ProjectsView } from "./features/projects/projects-view.tsx";
import { ProductionView } from "./features/production/production-view.tsx";
import { AssetsView } from "./features/assets/assets-view.tsx";
import { RenderView } from "./features/render/render-view.tsx";
import { SettingsView } from "./features/settings/settings-view.tsx";

const NAV: { view: View; label: string; icon: ReactNode }[] = [
  { view: "projects", label: "Projects", icon: <FolderOpen /> },
  { view: "production", label: "Production", icon: <Clapperboard /> },
  { view: "assets", label: "Assets", icon: <Boxes /> },
  { view: "render", label: "Render Queue", icon: <ListVideo /> },
  { view: "settings", label: "Settings", icon: <Settings /> },
];

export function App() {
  const [view, setView] = useAtom(viewAtom);
  const [theme, setTheme] = useAtom(themeAtom);
  const projectId = useAtomValue(currentProjectIdAtom);
  const project = useProject(projectId);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <TooltipProvider>
      <div className="flex h-full">
        <nav className="flex w-11 shrink-0 flex-col items-center gap-0.5 border-r border-border bg-panel py-2">
          <div className="mb-2 flex size-7 items-center justify-center text-xs font-bold tracking-tight text-fg" title="Calliope">
            C
          </div>
          {NAV.map((n) => (
            <Tooltip key={n.view} content={n.label}>
              <button
                onClick={() => setView(n.view)}
                aria-label={n.label}
                className={cn(
                  "relative flex size-8 items-center justify-center rounded-[var(--radius)] text-muted transition-colors hover:bg-raised hover:text-fg [&_svg]:size-4",
                  view === n.view && "bg-raised text-fg before:absolute before:top-1.5 before:bottom-1.5 before:-left-1.5 before:w-0.5 before:bg-accent",
                )}
              >
                {n.icon}
              </button>
            </Tooltip>
          ))}
          <div className="flex-1" />
          <Tooltip content={theme === "dark" ? "Light theme" : "Dark theme"}>
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
              className="flex size-8 items-center justify-center rounded-[var(--radius)] text-muted hover:bg-raised hover:text-fg [&_svg]:size-4"
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </button>
          </Tooltip>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-h-0 flex-1">
            {view === "projects" && <ProjectsView />}
            {view === "production" && <ProductionView />}
            {view === "assets" && <AssetsView />}
            {view === "render" && <RenderView />}
            {view === "settings" && <SettingsView />}
          </main>
          <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-border bg-panel px-3 text-2xs text-faint">
            <span className="font-medium text-muted">Calliope</span>
            <span>{project.data ? project.data.name : "No project open"}</span>
            {project.data && (
              <span className="tabular-nums">
                {project.data.settings.width}×{project.data.settings.height} · {project.data.settings.fps} fps · {project.data.settings.aspectRatio}
              </span>
            )}
            <span className="flex-1" />
            <span>Local · renders never leave this machine</span>
          </footer>
        </div>
      </div>
      <Toasts />
    </TooltipProvider>
  );
}
