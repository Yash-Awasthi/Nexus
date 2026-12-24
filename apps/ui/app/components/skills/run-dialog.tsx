// SPDX-License-Identifier: Apache-2.0
import { Loader2, Play, CircleX } from "lucide-react";
import { useState, useEffect } from "react";

import { useConfirm } from "~/components/confirm";
import { MissionProgress } from "~/components/skills/mission-progress";
import { type Skill, type MissionRecord } from "~/components/skills/types";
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

/** A set of skills and the task they are combined for; the server builds it when the run starts. */
export interface Composite {
  ids: string[];
  task: string;
  name: string;
}

/** Runs one skill, or a combined set, and shows the run as it happens. */
export function RunSkillDialog({
  skill: runSkill,
  composite: runComposite,
  onClose,
  ensureStored,
}: {
  skill: Skill | null;
  composite: Composite | null;
  onClose: () => void;
  ensureStored: (ids: string[]) => Promise<string[]>;
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [runGoal, setRunGoal] = useState("");
  const [runLoading, setRunLoading] = useState(false);
  const [runMission, setRunMission] = useState<MissionRecord | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [runTerse, setRunTerse] = useState(true);
  const [runShell, setRunShell] = useState(false);

  useEffect(() => {
    if (!runSkill && !runComposite) return;
    setRunGoal("");
    setRunMission(null);
    setRunError(null);
  }, [runSkill, runComposite]);

  useEffect(() => {
    // Poll the mission while it's live; stop when it reaches a terminal state.
    if (
      !runMission ||
      runMission.status === "completed" ||
      runMission.status === "failed" ||
      runMission.status === "aborted"
    ) {
      return;
    }
    const t = setInterval(() => {
      apiFetch<MissionRecord>(`/api/missions/${runMission.id}`)
        .then(setRunMission)
        .catch(() => {
          /* transient poll failure — keep trying */
        });
    }, 2000);
    return () => clearInterval(t);
  }, [runMission?.id, runMission?.status]);

  const handleRunSkill = async (overrides?: { continueFrom?: string; goal?: string }) => {
    const composite = runComposite;
    if (!runSkill && !composite && !overrides?.continueFrom) return;
    setRunLoading(true);
    setRunError(null);
    setRunMission(null);
    try {
      const goal =
        overrides?.goal?.trim() ||
        runGoal.trim() ||
        (composite
          ? `Execute the composite skill "${composite.name}" end-to-end: run its code, verify the output, and report the result.`
          : runSkill
            ? `Execute skill "${runSkill.name}" end-to-end: run its code, verify the output, and report the result.`
            : "");
      const skillIds = runSkill ? await ensureStored([runSkill.id]) : [];
      // Named here so a shell approval, which the server binds to this id, matches on the retry.
      const missionId = `mission-${crypto.randomUUID()}`;
      const start = (approvalId?: string) =>
        apiFetch<MissionRecord & { approvalId?: string }>("/api/missions", {
          method: "POST",
          body: JSON.stringify({
            goal,
            approvalId,
            missionId,
            shell: runShell,
            ...(composite
              ? { compress: { ids: composite.ids, task: composite.task } }
              : runSkill
                ? { skillIds }
                : {}),
            ...(overrides?.continueFrom ? { continueFrom: overrides.continueFrom } : {}),
            maxIterations: 3,
            think: true,
            outputStyle: runTerse ? "ponytail" : "normal",
          }),
        });
      let record = await start();
      if (record.approvalId) {
        const what = runShell
          ? "This runs the skill's code and lets it run shell commands on this machine, this one time."
          : "This runs the skill's code on this machine.";
        const ok = await confirm({
          title: "Allow this once?",
          body: what,
          action: "Allow and run",
          destructive: false,
        });
        if (!ok) return;
        await apiFetch(`/api/v1/exec/approvals/${record.approvalId}/approve`, { method: "POST" });
        record = await start(record.approvalId);
      }
      setRunMission(record);
    } catch (e) {
      setRunError(e instanceof Error ? e.message : "The skill could not be started. Try again.");
    } finally {
      setRunLoading(false);
    }
  };

  return (
    <Dialog
      open={!!runSkill || !!runComposite}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
          setRunMission(null);
          setRunError(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Play className="size-4" />
            {runComposite ? `Run ${runComposite.name}` : `Run ${runSkill?.name ?? "skill"}`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            A model runs the code, checks what it prints, and tries again if it fails. You can watch
            it here.
          </DialogDescription>
        </DialogHeader>

        {!runMission ? (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="rn-goal">What should it do? (optional)</Label>
              <Textarea
                id="rn-goal"
                placeholder={`Execute ${runComposite ? `composite "${runComposite.name}"` : `skill "${runSkill?.name ?? ""}"`} end-to-end and verify its output`}
                className="min-h-[80px] text-xs leading-relaxed"
                value={runGoal}
                onChange={(e) => setRunGoal(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="size-3.5 accent-primary"
                checked={runTerse}
                onChange={(e) => setRunTerse(e.target.checked)}
              />
              Keep the answer short
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="size-3.5 accent-primary"
                checked={runShell}
                onChange={(e) => setRunShell(e.target.checked)}
              />
              Allow shell commands (you are asked once before it starts)
            </label>
            {runError && (
              <p className="text-xs text-destructive">
                <CircleX className="inline size-3.5 mr-1" />
                {runError}
              </p>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  onClose();
                  setRunError(null);
                }}
              >
                Cancel
              </Button>
              <Button onClick={() => void handleRunSkill()} disabled={runLoading} className="gap-2">
                {runLoading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Starting…
                  </>
                ) : (
                  <>
                    <Play className="size-4" />
                    Run
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <MissionProgress
            mission={runMission}
            onReset={() => setRunMission(null)}
            onContinue={() => {
              if (runMission) {
                void handleRunSkill({ continueFrom: runMission.id, goal: runMission.goal });
              }
            }}
          />
        )}
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
