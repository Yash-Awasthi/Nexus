// SPDX-License-Identifier: Apache-2.0
import { Code, Download, ChevronDown, FileJson, FileText, Trash2, Play } from "lucide-react";

import { type Skill, languageColors } from "~/components/skills/types";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "~/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

function exportSkill(skill: Skill, format: "json" | "yaml") {
  if (format === "json") {
    const blob = new Blob([JSON.stringify(skill, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${skill.name.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    // Simple YAML serialization
    const yaml = [
      `name: "${skill.name}"`,
      `description: "${skill.description}"`,
      `language: ${skill.language}`,
      `tags: [${skill.tags.map((t) => `"${t}"`).join(", ")}]`,
      `code: |`,
      ...skill.code.split("\n").map((l) => `  ${l}`),
    ].join("\n");
    const blob = new Blob([yaml], { type: "text/yaml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${skill.name.toLowerCase().replace(/\s+/g, "-")}.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

export function SkillCard({
  skill,
  selected,
  onToggle,
  onView,
  onRun,
  onDelete,
}: {
  skill: Skill;
  selected: boolean;
  onToggle: () => void;
  onView: () => void;
  onRun: () => void;
  /** Left out for an example, which is not stored. */
  onDelete?: () => void;
}) {
  return (
    <Card
      className={`cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all ${
        selected ? "ring-2 ring-primary/50 bg-primary/5" : ""
      }`}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <input
              type="checkbox"
              aria-label={`Select ${skill.name} to merge or combine`}
              className="size-3.5 accent-primary shrink-0"
              checked={selected}
              onChange={onToggle}
            />
            <CardTitle className="text-sm truncate">{skill.name}</CardTitle>
          </div>
          <Badge
            variant="outline"
            className={`text-3xs shrink-0 ${languageColors[skill.language]}`}
          >
            {skill.language}
          </Badge>
        </div>
        <CardDescription className="text-xs">{skill.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1">
          {skill.tags.map((tag) => (
            <Badge key={tag} variant="secondary" className="text-3xs">
              {tag}
            </Badge>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {" "}
          <Button size="sm" variant="outline" className="flex-1 gap-2 text-xs" onClick={onView}>
            <Code className="size-3" />
            View code
          </Button>
          <Button size="sm" className="flex-1 gap-2 text-xs" title="Run this skill" onClick={onRun}>
            <Play className="size-3" />
            Run
          </Button>
          {/* Export dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2 gap-1 text-xs"
                title="More actions"
                aria-label={`More actions for ${skill.name}`}
              >
                <Download className="size-3" />
                <ChevronDown className="size-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="text-xs gap-2"
                onClick={() => exportSkill(skill, "json")}
              >
                <FileJson className="size-3.5" />
                Download as JSON
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-xs gap-2"
                onClick={() => exportSkill(skill, "yaml")}
              >
                <FileText className="size-3.5" />
                Download as YAML
              </DropdownMenuItem>
              {onDelete && (
                <DropdownMenuItem
                  className="text-xs gap-2 text-destructive focus:text-destructive"
                  onClick={onDelete}
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  );
}
