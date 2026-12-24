// SPDX-License-Identifier: Apache-2.0
import { Search, Plus, Upload, Loader2, GitMerge, Minimize2 } from "lucide-react";
import { useState, useEffect } from "react";

import { useConfirm } from "~/components/confirm";
import { AddSkillDialog } from "~/components/skills/add-dialog";
import { ViewSkillDialog } from "~/components/skills/code-viewer";
import { CompressDialog } from "~/components/skills/compress-dialog";
import { EXAMPLE_SKILLS } from "~/components/skills/examples";
import { ImportDialog } from "~/components/skills/import-dialog";
import { MergeDialog } from "~/components/skills/merge-dialog";
import { type Composite, RunSkillDialog } from "~/components/skills/run-dialog";
import { SkillCard } from "~/components/skills/skill-card";
import { type Skill, type BackendSkill, toSkill } from "~/components/skills/types";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { apiFetch } from "~/lib/api";

export default function SkillsPage() {
  const [confirm, confirmDialog] = useConfirm();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSelected, setMergeSelected] = useState<Set<string>>(new Set());
  const [mergeNotice, setMergeNotice] = useState<string | null>(null);
  const [compressOpen, setCompressOpen] = useState(false);
  const [runSkill, setRunSkill] = useState<Skill | null>(null);
  const [runComposite, setRunComposite] = useState<Composite | null>(null);

  const toggleMergeSelect = (id: string) => {
    setMergeSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const refreshSkills = () => {
    apiFetch<{ skills: BackendSkill[] }>("/api/skills")
      .then(({ skills: list }) => setSkills(list.length > 0 ? list.map(toSkill) : EXAMPLE_SKILLS))
      .catch(() => setError("Your skills could not be loaded. Reload the page to try again."));
  };

  /** Examples are shown before the user has any skills; one is saved for real the first time it is used. */
  const ensureStored = (ids: string[]): Promise<string[]> =>
    Promise.all(
      ids.map(async (id) => {
        const example = EXAMPLE_SKILLS.find((s) => s.id === id);
        if (!example) return id;
        const created = await apiFetch<BackendSkill>("/api/skills", {
          method: "POST",
          body: JSON.stringify({
            name: example.name,
            description: example.description,
            language: example.language.toLowerCase(),
            code: example.code,
          }),
        });
        setSkills((prev) => prev.map((s) => (s.id === id ? toSkill(created) : s)));
        return created.id;
      }),
    );

  // ── Load skills from API ─────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const { skills: list } = await apiFetch<{ skills: BackendSkill[] }>("/api/skills");
        if (!cancelled) setSkills(list.length > 0 ? list.map(toSkill) : EXAMPLE_SKILLS);
      } catch {
        if (!cancelled) setError("Your skills could not be loaded. Reload the page to try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = skills.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.description.toLowerCase().includes(search.toLowerCase()) ||
      s.tags.some((t) => t.toLowerCase().includes(search.toLowerCase())),
  );

  const handleDeleteSkill = async (id: string) => {
    const ok = await confirm({
      title: "Delete this skill?",
      body: "Agents that use it will no longer have it. This cannot be undone.",
      action: "Delete",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/skills/${id}`, { method: "DELETE" });
      setSkills((prev) => prev.filter((s) => s.id !== id));
      if (selectedSkill?.id === id) setSelectedSkill(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The skill could not be deleted. Try again.");
    }
  };

  const handleImportSkill = async (skill: Skill) => {
    try {
      const created = await apiFetch<BackendSkill>("/api/skills", {
        method: "POST",
        body: JSON.stringify({
          name: skill.name,
          description: skill.description,
          language: skill.language.toLowerCase(),
          code: skill.code,
        }),
      });
      setSkills((prev) => [toSkill(created), ...prev]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The skill could not be imported. Try again.");
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {confirmDialog}
      {error && (
        <div
          role="alert"
          className="fixed top-4 right-4 z-50 bg-destructive text-destructive-foreground text-xs px-3 py-2 rounded-md shadow-lg flex items-center gap-2"
        >
          {error}
          <button onClick={() => setError(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}
      {mergeNotice && (
        <div className="fixed top-14 right-4 z-50 bg-primary text-primary-foreground text-xs px-3 py-2 rounded-md shadow-lg flex items-center gap-2">
          {mergeNotice}
          <button onClick={() => setMergeNotice(null)} className="font-bold">
            ✕
          </button>
        </div>
      )}
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold">Skills</h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Pieces of code your agents can run. Write your own, or import one.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="size-4" />
              Import
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={mergeSelected.size < 2}
              title={
                mergeSelected.size < 2
                  ? "Choose at least two skills to merge"
                  : "Join the chosen skills into one"
              }
              onClick={() => setMergeOpen(true)}
            >
              <GitMerge className="size-4" />
              Merge ({mergeSelected.size})
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={mergeSelected.size === 0}
              title={
                mergeSelected.size === 0
                  ? "Choose at least one skill"
                  : "Make one skill with only the parts a task needs"
              }
              onClick={() => setCompressOpen(true)}
            >
              <Minimize2 className="size-4" />
              Combine for a task ({mergeSelected.size})
            </Button>
            <Button size="sm" className="gap-2" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" />
              Add skill
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search skills"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Grid */}
        {skills.some((s) => EXAMPLE_SKILLS.includes(s)) && (
          <p className="text-sm text-muted-foreground">
            You have no skills yet, so these are examples. Running one saves it to your skills.
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              selected={mergeSelected.has(skill.id)}
              onToggle={() => toggleMergeSelect(skill.id)}
              onView={() => setSelectedSkill(skill)}
              onRun={() => setRunSkill(skill)}
              onDelete={
                EXAMPLE_SKILLS.includes(skill) ? undefined : () => void handleDeleteSkill(skill.id)
              }
            />
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="text-center py-12 text-muted-foreground text-sm">
            No skills match your search.
          </div>
        )}
      </div>

      <ViewSkillDialog skill={selectedSkill} onClose={() => setSelectedSkill(null)} />
      <RunSkillDialog
        skill={runSkill}
        composite={runComposite}
        onClose={() => {
          setRunSkill(null);
          setRunComposite(null);
        }}
        ensureStored={ensureStored}
      />
      <CompressDialog
        open={compressOpen}
        onOpenChange={setCompressOpen}
        selected={mergeSelected}
        ensureStored={ensureStored}
        onSaved={refreshSkills}
        onRun={setRunComposite}
      />
      <MergeDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        selected={mergeSelected}
        ensureStored={ensureStored}
        onMerged={(notice) => {
          setMergeNotice(notice);
          setMergeSelected(new Set());
          refreshSkills();
        }}
        onError={setError}
      />
      <AddSkillDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={(skill) => setSkills((prev) => [skill, ...prev])}
        onError={setError}
      />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} onImport={handleImportSkill} />
    </div>
  );
}
