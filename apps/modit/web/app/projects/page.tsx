"use client";

import { useState } from "react";
import { useProjects, useCreateProject } from "@/lib/modit-api";
import { useRequireLogin } from "@/lib/use-auth";
import { FolderOpen, Plus, X, Calendar, IndianRupee } from "lucide-react";
import { Button, Input, Textarea, Card, EmptyState, FormRow, StatusPill } from "@/lib/modit-ui";
import { useToast } from "@foundation/ui";
import { useModalBehavior } from "@/lib/use-modal-behavior";

export default function ProjectsPage() {
  const toast = useToast();
  const [showCreateModal, setShowCreateModal] = useState(false);
  useModalBehavior(showCreateModal, () => setShowCreateModal(false));
  const [newProject, setNewProject] = useState({ name: "", notes: "", budget_amount: "" });
  const { data: projects } = useProjects();
  const createProject = useCreateProject();
  const requireLogin = useRequireLogin();
  const fallbackProjects = [
    { id: "pr1", name: "Skyline Residency Phase 2", project_code: "SKY-2026-P2", status: "active", notes: "Premium 48-unit residential complex with modern amenities", budget_amount: 12000000, start_date: "2026-01-15" },
    { id: "pr2", name: "Greenfield IT Park", project_code: "GRF-2026-01", status: "active", notes: "12-storey commercial IT park with LEED Gold certification", budget_amount: 45000000, start_date: "2026-03-01" },
    { id: "pr3", name: "Heritage Mall Renovation", project_code: "HER-2026-R1", status: "completed", notes: "Complete interior renovation of 3-storey shopping mall", budget_amount: 8500000, start_date: "2025-09-10" },
  ];
  const projectList = projects ?? fallbackProjects;

  const handleCreateProject = async () => {
    if (!newProject.name) return;
    if (!requireLogin()) return; // projects are account-bound; guests use login first
    try {
      await createProject.mutateAsync({ name: newProject.name, notes: newProject.notes, budget_amount: parseFloat(newProject.budget_amount) || null } as never);
      setShowCreateModal(false);
      toast.success("Project created", `"${newProject.name}" added to your workspace.`);
      setNewProject({ name: "", notes: "", budget_amount: "" });
    } catch {
      toast.error("Could not save project", "Server unreachable — please try again.");
    }
  };

  return (
    <div className="fx-page">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h1 text-[var(--text-primary)]">Projects</h1>
          <p className="text-[var(--text-secondary)]">Manage site projects and orders</p>
        </div>
        <Button className="whitespace-nowrap shrink-0" onClick={() => setShowCreateModal(true)}><Plus className="h-4 w-4 shrink-0" /> New Project</Button>
      </div>

      {projectList.length === 0 ? (
        <EmptyState icon={<FolderOpen className="h-8 w-8" />} title="No projects yet" description="Create your first project to get started" action={<Button onClick={() => setShowCreateModal(true)}>Create Project</Button>} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projectList.map((project) => (
            <div key={project.id} className="animate-[fadeIn_0.4s_ease-out] transition-all hover:-translate-y-0.5">
              <Card className="p-6 h-full">
                <div className="flex items-start justify-between mb-3">
                  <h3 className="font-semibold text-[var(--text-primary)]">{project.name ?? `#${project.id.slice(0, 8)}`}</h3>
                  <StatusPill status={project.status ?? "active"} />
                </div>
                {project.notes && <p className="mb-3 text-sm text-[var(--text-secondary)] line-clamp-2">{project.notes}</p>}
                {project.budget_amount != null && (
                  <div className="mb-3 flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
                    <IndianRupee className="h-3.5 w-3.5" /> Budget: ₹{(project.budget_amount ?? 0).toLocaleString("en-IN")}
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  {project.start_date && (
                    <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                      <Calendar className="h-3 w-3" /> {new Date(project.start_date).toLocaleDateString()}
                    </div>
                  )}
                  <span className="text-xs text-[var(--text-muted)]">Code: {project.project_code}</span>
                </div>
              </Card>
            </div>
          ))}
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-modal flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-[fadeIn_0.4s_ease-out]" onClick={() => setShowCreateModal(false)}>
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-card)] p-6 shadow-xl border border-[var(--border)] animate-[scaleIn_0.2s_ease-out]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-h4 text-[var(--text-primary)]">New Project</h2>
              <button onClick={() => setShowCreateModal(false)} className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4">
              <FormRow label="Name" required>
                <Input value={newProject.name} onChange={(e) => setNewProject({ ...newProject, name: e.target.value })} placeholder="e.g. Commercial Building" />
              </FormRow>
              <FormRow label="Notes">
                <Textarea rows={3} value={newProject.notes} onChange={(e) => setNewProject({ ...newProject, notes: e.target.value })} />
              </FormRow>
              <FormRow label="Budget (₹)">
                <Input type="number" value={newProject.budget_amount} onChange={(e) => setNewProject({ ...newProject, budget_amount: e.target.value })} placeholder="0" />
              </FormRow>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setShowCreateModal(false)}>Cancel</Button>
              <Button onClick={handleCreateProject} disabled={createProject.isPending}>{createProject.isPending ? "Creating..." : "Create Project"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
