// SPDX-License-Identifier: Apache-2.0
import { Plus, Loader2 } from "lucide-react";
import { useState } from "react";

import {
  type Skill,
  type BackendSkill,
  toSkill,
  type AddSkillForm,
} from "~/components/skills/types";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { apiFetch } from "~/lib/api";

/** Writes a new skill by hand. */
export function AddSkillDialog({
  open: addOpen,
  onOpenChange: setAddOpen,
  onCreated,
  onError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (skill: Skill) => void;
  onError: (message: string) => void;
}) {
  const [addLoading, setAddLoading] = useState(false);
  const [addForm, setAddForm] = useState<AddSkillForm>({
    name: "",
    description: "",
    language: "",
    tags: "",
    code: "",
  });

  const handleAddSkill = async () => {
    if (!addForm.name || !addForm.language) return;
    setAddLoading(true);
    try {
      const created = await apiFetch<BackendSkill>("/api/skills", {
        method: "POST",
        body: JSON.stringify({
          name: addForm.name,
          description: addForm.description || "No description",
          language: addForm.language.toLowerCase(),
          code: addForm.code || "# No code provided",
        }),
      });
      onCreated(toSkill(created));
      setAddOpen(false);
      setAddForm({ name: "", description: "", language: "", tags: "", code: "" });
    } catch (e) {
      onError(e instanceof Error ? e.message : "The skill could not be saved. Try again.");
    } finally {
      setAddLoading(false);
    }
  };

  return (
    <Dialog open={addOpen} onOpenChange={setAddOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="size-4" />
            Add skill
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="sk-name">Name</Label>
            <Input
              id="sk-name"
              placeholder="Word count"
              value={addForm.name}
              onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-description">Description</Label>
            <Input
              id="sk-description"
              placeholder="What does this skill do?"
              value={addForm.description}
              onChange={(e) => setAddForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-language">Language</Label>
            <Select
              value={addForm.language}
              onValueChange={(v) => setAddForm((f) => ({ ...f, language: v as Skill["language"] }))}
            >
              <SelectTrigger id="sk-language">
                <SelectValue placeholder="Choose a language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Python">Python</SelectItem>
                <SelectItem value="TypeScript">TypeScript</SelectItem>
                <SelectItem value="JavaScript">JavaScript</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-tags">Tags</Label>
            <Input
              id="sk-tags"
              placeholder="For example: data, reports"
              value={addForm.tags}
              onChange={(e) => setAddForm((f) => ({ ...f, tags: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sk-code">Code</Label>
            <Textarea
              id="sk-code"
              placeholder={`def my_skill():\n    pass`}
              className="min-h-[160px] font-mono text-xs leading-relaxed"
              value={addForm.code}
              onChange={(e) => setAddForm((f) => ({ ...f, code: e.target.value }))}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAddOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleAddSkill}
            disabled={!addForm.name || !addForm.language || addLoading}
            className="gap-2"
          >
            {addLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Adding…
              </>
            ) : (
              <>
                <Plus className="size-4" />
                Add skill
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
