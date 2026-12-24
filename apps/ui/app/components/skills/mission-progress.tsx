// SPDX-License-Identifier: Apache-2.0
import { Loader2, Play, CircleCheck, CircleX, Clock, RefreshCw } from "lucide-react";

import { type MissionRecord } from "~/components/skills/types";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { DialogFooter } from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";

const PHASE_LABELS: Record<string, string> = {
  started: "Started",
  thinking: "Thinking",
  acting: "Working",
  spawning: "Starting helpers",
  reviewing: "Reviewing",
  improving: "Improving",
  completed: "Completed",
  failed: "Did not finish",
  aborted: "Stopped",
};

/** Live view of a skill-execution mission: phases, review verdict, output.
 *  `onContinue` renders a "Continue from here" action on terminal runs — it
 *  re-runs the mission with the prior run's execution memory attached. */
export function MissionProgress({
  mission,
  onReset,
  onContinue,
}: {
  mission: MissionRecord;
  onReset: () => void;
  onContinue?: () => void;
}) {
  const running = mission.status === "running";
  return (
    <div className="space-y-4 py-2">
      {/* Status header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {running ? (
            <Loader2 className="size-4 animate-spin text-primary shrink-0" />
          ) : mission.status === "completed" && mission.accepted ? (
            <CircleCheck className="size-4 text-success shrink-0" />
          ) : mission.status === "failed" || mission.status === "aborted" ? (
            <CircleX className="size-4 text-destructive shrink-0" />
          ) : (
            <Clock className="size-4 text-muted-foreground shrink-0" />
          )}
          <span className="text-sm font-medium capitalize">{mission.status}</span>
          {mission.lastReview && (
            <Badge
              variant={
                mission.lastReview.unparsed
                  ? "secondary"
                  : mission.lastReview.verdict === "accept"
                    ? "default"
                    : "destructive"
              }
              className="text-3xs"
            >
              {mission.lastReview.unparsed
                ? "the check gave no clear answer"
                : `checked: ${mission.lastReview.score}/100, ${mission.lastReview.verdict === "accept" ? "passed" : "not passed"}`}
            </Badge>
          )}
          {mission.memoryFrom && (
            <Badge variant="secondary" className="text-3xs">
              continues {mission.memoryFrom.missionId.slice(-8)} — {mission.memoryFrom.outcome}
            </Badge>
          )}
        </div>
        <span className="text-3xs text-muted-foreground shrink-0">
          try {mission.iteration + 1} of {mission.maxIterations} · {mission.actingSteps} steps ·{" "}
          {(mission.usage?.totalTokens ?? 0).toLocaleString()} tokens
        </span>
      </div>

      {mission.skills && mission.skills.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {mission.skills.map((s) => (
            <Badge key={s.id} variant="secondary" className="text-3xs">
              skill: {s.name}
            </Badge>
          ))}
        </div>
      )}

      {/* Phase timeline */}
      <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-md border p-3">
        {mission.phases.map((p, i) => (
          <div key={i} className="flex items-start gap-2 text-xs">
            <span className="text-muted-foreground shrink-0">
              {new Date(p.timestamp).toLocaleTimeString()}
            </span>
            <span className="font-medium shrink-0">{PHASE_LABELS[p.phase] ?? p.phase}</span>
            {p.note && <span className="min-w-0 truncate text-muted-foreground">{p.note}</span>}
          </div>
        ))}
      </div>

      {mission.error && (
        <p className="text-xs text-destructive">
          <CircleX className="inline size-3.5 mr-1" />
          {mission.error}
        </p>
      )}

      {/* Result */}
      {mission.finalContent && (
        <div className="space-y-1.5">
          <Label className="text-xs">Result</Label>
          <pre className="max-h-48 overflow-y-auto rounded-md bg-muted p-3 text-xs leading-relaxed whitespace-pre-wrap">
            {mission.finalContent}
          </pre>
        </div>
      )}

      <DialogFooter>
        {!running && onContinue && (
          <Button onClick={onContinue} className="gap-2">
            <RefreshCw className="size-3" />
            Continue from here
          </Button>
        )}
        {!running && (
          <Button variant="outline" onClick={onReset} className="gap-2">
            <Play className="size-3" />
            Run again
          </Button>
        )}
        <Button variant="outline" onClick={onReset}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}
