// SPDX-License-Identifier: Apache-2.0
import { Loader2, Play, CircleX, Minimize2, Save } from "lucide-react";
import { useState, useEffect } from "react";

import { type Composite } from "~/components/skills/run-dialog";
import { type CompressResponse } from "~/components/skills/types";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { apiFetch } from "~/lib/api";

/** Combines the selected skills into one, holding only what a task needs. */
export function CompressDialog({
  open: compressOpen,
  onOpenChange: setCompressOpen,
  selected: mergeSelected,
  ensureStored,
  onSaved,
  onRun,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: Set<string>;
  ensureStored: (ids: string[]) => Promise<string[]>;
  onSaved: () => void;
  onRun: (composite: Composite) => void;
}) {
  const [compressTask, setCompressTask] = useState("");
  const [compressLoading, setCompressLoading] = useState(false);
  const [compressResult, setCompressResult] = useState<CompressResponse | null>(null);
  const [compressForm, setCompressForm] = useState({ polish: false, save: false });
  const [compressError, setCompressError] = useState<string | null>(null);

  useEffect(() => {
    if (!compressOpen) return;
    setCompressTask("");
    setCompressResult(null);
    setCompressError(null);
  }, [compressOpen]);

  const handleCompressSkills = async (save: boolean) => {
    const ids = [...mergeSelected];
    if (ids.length === 0 || !compressTask.trim()) return;
    setCompressLoading(true);
    setCompressError(null);
    try {
      const res = await apiFetch<CompressResponse>("/api/skills/compress", {
        method: "POST",
        body: JSON.stringify({
          ids: await ensureStored(ids),
          task: compressTask.trim(),
          polish: compressForm.polish,
          save,
        }),
      });
      setCompressResult(res);
      if (save && res.skill) onSaved();
    } catch (e) {
      setCompressError(e instanceof Error ? e.message : "Failed to compress skills");
    } finally {
      setCompressLoading(false);
    }
  };

  return (
    <Dialog
      open={compressOpen}
      onOpenChange={(open) => {
        if (!open && !compressLoading) {
          setCompressOpen(false);
          setCompressResult(null);
          setCompressError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Minimize2 className="size-4" />
            Compress {mergeSelected.size} Skills for a Task
          </DialogTitle>
          <DialogDescription className="text-xs">
            Generates ONE temporary composite skill containing only the capabilities relevant to
            your task — optimized for context-token reduction, not just file organization.
          </DialogDescription>
        </DialogHeader>

        {!compressResult ? (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="cp-task">What are you building?</Label>
              <Textarea
                id="cp-task"
                placeholder="e.g. build a frontend landing page with a hero section and responsive grid — but not the payment logic"
                className="min-h-[90px] text-xs leading-relaxed"
                value={compressTask}
                onChange={(e) => setCompressTask(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="size-3.5 accent-primary"
                  checked={compressForm.polish}
                  onChange={(e) => setCompressForm((f) => ({ ...f, polish: e.target.checked }))}
                />
                AI-polish the composite (uses LLM tokens)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="size-3.5 accent-primary"
                  checked={compressForm.save}
                  onChange={(e) => setCompressForm((f) => ({ ...f, save: e.target.checked }))}
                />
                Save as a skill (off = temporary, for the current context only)
              </label>
            </div>
            {compressError && (
              <p className="text-xs text-destructive">
                <CircleX className="inline size-3.5 mr-1" />
                {compressError}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setCompressOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => void handleCompressSkills(false)}
                disabled={!compressTask.trim() || compressLoading}
                className="gap-2"
              >
                {compressLoading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Compressing...
                  </>
                ) : (
                  <>
                    <Minimize2 className="size-4" />
                    Compress
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {/* Token report */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md border p-2 text-center">
                <div className="text-lg font-semibold">
                  {compressResult.report.inputTokens.toLocaleString()}
                </div>
                <div className="text-3xs text-muted-foreground">tokens before</div>
              </div>
              <div className="rounded-md border p-2 text-center">
                <div className="text-lg font-semibold">
                  {compressResult.report.outputTokens.toLocaleString()}
                </div>
                <div className="text-3xs text-muted-foreground">tokens after</div>
              </div>
              <div className="rounded-md border p-2 text-center border-primary/40 bg-primary/5">
                <div className="text-lg font-semibold text-primary">
                  {compressResult.report.estimatedTokensSaved.toLocaleString()}
                  <span className="text-xs ml-1">
                    ({(compressResult.report.savedRatio * 100).toFixed(0)}%)
                  </span>
                </div>
                <div className="text-3xs text-muted-foreground">tokens saved</div>
              </div>
            </div>

            {/* Kept / dropped */}
            <div className="flex flex-wrap gap-1">
              <Badge variant="secondary" className="text-3xs">
                matched by{" "}
                {compressResult.report.matchSource === "semantic"
                  ? "semantic embeddings"
                  : "keywords"}
              </Badge>
              {compressResult.report.keptSkills.map((s) => (
                <Badge key={s.id} variant="default" className="text-3xs">
                  kept: {s.name} ({s.score})
                </Badge>
              ))}
              {compressResult.report.droppedSkills.map((s) => (
                <Badge key={s.id} variant="outline" className="text-3xs text-muted-foreground">
                  dropped: {s.name}
                </Badge>
              ))}
            </div>
            {compressResult.report.polished && (
              <p className="text-xs text-muted-foreground">
                AI-polished
                {compressResult.report.polishServedBy
                  ? ` via ${compressResult.report.polishServedBy}`
                  : ""}
              </p>
            )}
            {compressResult.report.polishError && (
              <p className="text-xs text-muted-foreground">
                AI polish failed — deterministic composite kept: {compressResult.report.polishError}
              </p>
            )}

            {/* Code preview */}
            <div className="space-y-1.5">
              <Label className="text-xs">{compressResult.composite.name}</Label>
              <pre className="max-h-48 overflow-y-auto rounded-md bg-muted p-3 text-xs leading-relaxed whitespace-pre-wrap">
                {compressResult.composite.code.slice(0, 3000)}
                {compressResult.composite.code.length > 3000 ? "\n…" : ""}
              </pre>
            </div>

            <DialogFooter>
              {!compressResult.skill && (
                <Button
                  variant="outline"
                  onClick={() => void handleCompressSkills(true)}
                  disabled={compressLoading}
                  className="gap-2"
                >
                  {compressLoading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="size-4" />
                      Save as Skill
                    </>
                  )}
                </Button>
              )}
              {compressResult.skill && (
                <p className="text-xs text-muted-foreground mr-auto">Saved as a skill ✓</p>
              )}
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => {
                  const kept = compressResult.report.keptSkills;
                  if (kept.length === 0) return;
                  onRun({
                    ids: kept.map((k) => k.id),
                    task: compressTask.trim(),
                    name: compressResult.composite.name,
                  });
                  setCompressOpen(false);
                }}
              >
                <Play className="size-4" />
                Run as Mission
              </Button>
              <Button onClick={() => setCompressOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
