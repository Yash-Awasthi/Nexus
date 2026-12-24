// SPDX-License-Identifier: Apache-2.0
import { Loader2, GitMerge } from "lucide-react";
import { useState } from "react";

import { type BackendSkill } from "~/components/skills/types";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { apiFetch } from "~/lib/api";

/** Merges the selected skills into one stored skill. */
export function MergeDialog({
  open: mergeOpen,
  onOpenChange: setMergeOpen,
  selected: mergeSelected,
  ensureStored,
  onMerged,
  onError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: Set<string>;
  ensureStored: (ids: string[]) => Promise<string[]>;
  onMerged: (notice: string) => void;
  onError: (message: string) => void;
}) {
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeForm, setMergeForm] = useState({
    name: "",
    description: "",
    deleteOriginals: true,
    polish: false,
  });

  const handleMergeSkills = async () => {
    const ids = [...mergeSelected];
    if (ids.length < 2) return;
    setMergeLoading(true);
    try {
      const res = await apiFetch<{
        skill: BackendSkill;
        report: {
          estimatedTokensSaved: number;
          inputTokens: number;
          outputTokens: number;
          polished: boolean;
          polishError?: string;
          polishServedBy?: string;
        };
      }>("/api/skills/merge", {
        method: "POST",
        body: JSON.stringify({
          ids: await ensureStored(ids),
          name: mergeForm.name || undefined,
          description: mergeForm.description || undefined,
          deleteOriginals: mergeForm.deleteOriginals,
          polish: mergeForm.polish,
        }),
      });
      onMerged(
        `Merged ${ids.length} skills into “${res.skill.name}” — ` +
          `~${res.report.estimatedTokensSaved.toLocaleString()} tokens saved` +
          (res.report.polished
            ? ` (tidied${res.report.polishServedBy ? ` via ${res.report.polishServedBy}` : ""})`
            : res.report.polishError
              ? " (tidying did not work, so the code is joined as it was)"
              : "") +
          ` (${res.report.inputTokens.toLocaleString()} → ${res.report.outputTokens.toLocaleString()})`,
      );
      setMergeOpen(false);
      setMergeForm({ name: "", description: "", deleteOriginals: true, polish: false });
    } catch (e) {
      onError(e instanceof Error ? e.message : "The skills could not be merged. Try again.");
    } finally {
      setMergeLoading(false);
    }
  };

  return (
    <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="size-4" />
            Merge {mergeSelected.size} skills
          </DialogTitle>
          <DialogDescription className="text-xs">
            Joins the chosen skills into one.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="mg-name">New skill name</Label>
            <Input
              id="mg-name"
              placeholder={`Merged skill (${mergeSelected.size})`}
              value={mergeForm.name}
              onChange={(e) => setMergeForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mg-description">Description</Label>
            <Input
              id="mg-description"
              placeholder="What does the merged skill do?"
              value={mergeForm.description}
              onChange={(e) => setMergeForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="size-3.5 accent-primary"
              checked={mergeForm.deleteOriginals}
              onChange={(e) => setMergeForm((f) => ({ ...f, deleteOriginals: e.target.checked }))}
            />
            Delete the original skills after merging
          </label>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="size-3.5 accent-primary"
              checked={mergeForm.polish}
              onChange={(e) => setMergeForm((f) => ({ ...f, polish: e.target.checked }))}
            />
            Tidy the result with a model (costs a little)
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setMergeOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleMergeSkills} disabled={mergeLoading} className="gap-2">
            {mergeLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Merging…
              </>
            ) : (
              <>
                <GitMerge className="size-4" />
                Merge skills
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
