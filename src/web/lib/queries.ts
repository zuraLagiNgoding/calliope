import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import type { ProjectInfo, Script, Storyboard } from "../../shared/domain.ts";
import type { AiRequestRecord, AiUsageSummary, Provider, TaskAssignment } from "../../shared/ai.ts";
import type { AppSettings, AssetFile, HistoryEntry, ToolStatus } from "../../shared/api.ts";

export type ProjectListItem = ProjectInfo | { id: string; path: string; missing: true };

export const qk = {
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  doc: (id: string, kind: "script" | "storyboard") => ["doc", id, kind] as const,
  history: (id: string, kind: "script" | "storyboard") => ["history", id, kind] as const,
  assets: (id: string) => ["assets", id] as const,
  providers: ["providers"] as const,
  assignments: ["assignments"] as const,
  requests: ["ai-requests"] as const,
  usage: ["ai-usage"] as const,
  settings: ["settings"] as const,
  tools: ["tools"] as const,
};

export const useProjects = () => useQuery({ queryKey: qk.projects, queryFn: () => api.get<ProjectListItem[]>("/projects") });

export const useProject = (id: string | null) =>
  useQuery({ queryKey: qk.project(id ?? ""), queryFn: () => api.get<ProjectInfo>(`/projects/${id}`), enabled: !!id, retry: false });

export const useScript = (id: string) => useQuery({ queryKey: qk.doc(id, "script"), queryFn: () => api.get<Script>(`/projects/${id}/script`) });

export const useStoryboard = (id: string) =>
  useQuery({ queryKey: qk.doc(id, "storyboard"), queryFn: () => api.get<Storyboard>(`/projects/${id}/storyboard`) });

export const useHistory = (id: string, kind: "script" | "storyboard", enabled: boolean) =>
  useQuery({ queryKey: qk.history(id, kind), queryFn: () => api.get<HistoryEntry[]>(`/projects/${id}/history/${kind}`), enabled });

export const useAssets = (id: string) => useQuery({ queryKey: qk.assets(id), queryFn: () => api.get<AssetFile[]>(`/projects/${id}/assets`) });

export const useProviders = () => useQuery({ queryKey: qk.providers, queryFn: () => api.get<Provider[]>("/providers") });
export const useAssignments = () => useQuery({ queryKey: qk.assignments, queryFn: () => api.get<TaskAssignment[]>("/ai/assignments") });
export const useAiRequests = (projectId?: string) =>
  useQuery({
    queryKey: [...qk.requests, projectId ?? "all"],
    queryFn: () => api.get<AiRequestRecord[]>(`/ai/requests?limit=200${projectId ? `&projectId=${projectId}` : ""}`),
  });
export const useAiUsage = () => useQuery({ queryKey: qk.usage, queryFn: () => api.get<AiUsageSummary[]>("/ai/usage") });
export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: () => api.get<AppSettings>("/settings") });
export const useTools = () => useQuery({ queryKey: qk.tools, queryFn: () => api.get<ToolStatus[]>("/tools"), staleTime: 60_000 });
