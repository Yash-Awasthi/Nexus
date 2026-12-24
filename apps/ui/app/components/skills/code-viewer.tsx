// SPDX-License-Identifier: Apache-2.0
import { Code, Copy, Check } from "lucide-react";
import { useState } from "react";

import { type Skill, languageColors } from "~/components/skills/types";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "~/components/ui/dialog";

function CodeViewer({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const lines = code.split("\n");

  const handleCopy = () => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-md bg-muted border border-border overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-muted">
        <span className="text-3xs text-muted-foreground font-mono">{lines.length} lines</span>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs gap-1 text-muted-foreground hover:text-muted-foreground"
          onClick={handleCopy}
        >
          {copied ? (
            <>
              <Check className="size-3 text-success" />
              <span className="text-success">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="size-3" />
              Copy
            </>
          )}
        </Button>
      </div>
      <div className="overflow-auto max-h-96">
        <table className="w-full text-xs font-mono leading-relaxed">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="hover:bg-muted">
                <td className="select-none text-right pr-3 pl-3 py-0 text-muted-foreground w-8 min-w-[2.5rem]">
                  {i + 1}
                </td>
                <td className="pr-4 py-0 text-muted-foreground whitespace-pre">
                  {line || "\u00a0"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ViewSkillDialog({ skill, onClose }: { skill: Skill | null; onClose: () => void }) {
  return (
    <Dialog open={!!skill} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Code className="size-4" />
            {skill?.name}
            {skill && (
              <Badge
                variant="outline"
                className={`text-3xs ml-2 ${languageColors[skill.language]}`}
              >
                {skill.language}
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>
        {skill && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{skill.description}</p>
            <div className="flex flex-wrap gap-1 mb-1">
              {skill.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-3xs">
                  {tag}
                </Badge>
              ))}
            </div>
            <CodeViewer code={skill.code} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
