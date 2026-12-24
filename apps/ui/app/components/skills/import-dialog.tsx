// SPDX-License-Identifier: Apache-2.0
import { Upload, Loader2 } from "lucide-react";
import { useState } from "react";

import { type Skill } from "~/components/skills/types";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "~/components/ui/dialog";

export function ImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImport: (skill: Skill) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processFile = (file: File) => {
    setFileName(file.name);
    setImporting(true);
    setError(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const content = ev.target?.result as string;
        if (file.name.endsWith(".json")) {
          const data = JSON.parse(content) as Partial<Skill>;
          const newSkill: Skill = {
            id: `sk_import_${Date.now()}`,
            name: data.name || file.name.replace(/\.\w+$/, ""),
            description: data.description || "Imported skill",
            language: data.language || "Python",
            tags: Array.isArray(data.tags) ? data.tags : ["imported"],
            code: data.code || content,
          };
          onImport(newSkill);
          onOpenChange(false);
        } else if (file.name.endsWith(".yaml") || file.name.endsWith(".yml")) {
          // Simple YAML key-value parsing
          const lines = content.split("\n");
          const parsed: Record<string, string> = {};
          const codeLines: string[] = [];
          let inCode = false;

          for (const line of lines) {
            if (inCode) {
              if (line.startsWith("  ")) {
                codeLines.push(line.slice(2));
              } else if (line.trim() === "") {
                codeLines.push("");
              } else {
                inCode = false;
              }
            }
            const match = /^(\w+):\s*(.+)/.exec(line);
            if (match) {
              const key = match[1];
              const val = match[2].replace(/^["']|["']$/g, "");
              parsed[key] = val;
            }
            if (/^code:\s*\|/.exec(line)) {
              inCode = true;
            }
          }

          const newSkill: Skill = {
            id: `sk_import_${Date.now()}`,
            name: parsed.name || file.name.replace(/\.\w+$/, ""),
            description: parsed.description || "Imported skill",
            language: (parsed.language as Skill["language"]) || "Python",
            tags: parsed.tags
              ? parsed.tags
                  .replace(/[[\]]/g, "")
                  .split(",")
                  .map((t) => t.trim().replace(/^["']|["']$/g, ""))
                  .filter(Boolean)
              : ["imported"],
            code: codeLines.length > 0 ? codeLines.join("\n") : content,
          };
          onImport(newSkill);
          onOpenChange(false);
        } else {
          // Plain text / code file - treat as code
          const newSkill: Skill = {
            id: `sk_import_${Date.now()}`,
            name: file.name.replace(/\.\w+$/, ""),
            description: "Imported from file",
            language:
              file.name.endsWith(".ts") || file.name.endsWith(".tsx")
                ? "TypeScript"
                : file.name.endsWith(".js") || file.name.endsWith(".jsx")
                  ? "JavaScript"
                  : "Python",
            tags: ["imported"],
            code: content,
          };
          onImport(newSkill);
          onOpenChange(false);
        }
      } catch {
        setError(
          "This file could not be read as a skill. Check that it is valid JSON, YAML or code.",
        );
      }
      setImporting(false);
      setFileName(null);
    };
    reader.onerror = () => {
      setError("The file could not be read. Try again.");
      setImporting(false);
      setFileName(null);
    };
    reader.readAsText(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="size-4" />
            Import a skill
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">Choose a skill file or a code file.</p>

          {error && (
            <div
              role="alert"
              className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-md px-3 py-2"
            >
              {error}
            </div>
          )}

          {/* Hidden file input */}
          <input
            type="file"
            accept=".json,.yaml,.yml,.py,.ts,.tsx,.js,.jsx,.txt"
            className="hidden"
            id="skill-file-input"
            onChange={handleFileInput}
          />

          {/* Drop zone */}
          <div
            className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer ${
              dragging
                ? "border-primary bg-primary/5"
                : "border-border hover:border-primary/50 hover:bg-muted/30"
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) processFile(file);
            }}
            onClick={() => {
              document.getElementById("skill-file-input")?.click();
            }}
          >
            {importing ? (
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="size-8 text-primary animate-spin" />
                <p className="text-sm text-muted-foreground">Importing {fileName}…</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="size-8 text-muted-foreground" />
                <p className="text-sm font-medium">Drop a file here or click to browse</p>
                <p className="text-xs text-muted-foreground">
                  Supports .json, .yaml, .py, .ts, .js files
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
