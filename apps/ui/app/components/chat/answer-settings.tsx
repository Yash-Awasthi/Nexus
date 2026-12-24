// SPDX-License-Identifier: Apache-2.0
import { Settings2 } from "lucide-react";

import { MODES } from "~/components/chat/types";
import { type AnswerSettings } from "~/components/chat/use-answer-settings";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { STM_MODULES } from "~/lib/stm";

export function AnswerSettingsMenu({ settings }: { settings: AnswerSettings }) {
  const { mode, setMode, debate, setDebate, blind, toggleBlind } = settings;
  const { templates, templateId, setTemplateId, activeSTM, toggleSTM } = settings;
  const modeLabel = MODES.find((m) => m.id === mode)?.label ?? "Standard";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="How they answer">
          <Settings2 /> {templates.find((t) => t.id === templateId)?.name ?? modeLabel}
          {debate ? " · 2 rounds" : ""}
          {activeSTM.length ? ` · ${activeSTM.length} style` : ""}
          {blind ? " · names hidden" : ""}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72">
        <DropdownMenuLabel>How they answer</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode} onValueChange={setMode}>
          {MODES.map((m) => (
            <DropdownMenuRadioItem key={m.id} value={m.id} className="items-start">
              <div className="grid">
                <span>{m.label}</span>
                <span className="text-xs text-muted-foreground">{m.hint}</span>
              </div>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {templates.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Ready-made setup</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={templateId} onValueChange={setTemplateId}>
              <DropdownMenuRadioItem value="">None</DropdownMenuRadioItem>
              {templates.map((t) => (
                <DropdownMenuRadioItem key={t.id} value={t.id}>
                  {t.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={debate} onCheckedChange={setDebate}>
          Let models read each other&apos;s answers, then improve
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={blind} onCheckedChange={toggleBlind}>
          Hide model names until you ask to see them
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Answer style</DropdownMenuLabel>
        {STM_MODULES.map((m) => (
          <DropdownMenuCheckboxItem
            key={m.id}
            checked={activeSTM.includes(m.id)}
            onCheckedChange={() => toggleSTM(m.id)}
            className="items-start"
          >
            <div className="grid">
              <span>{m.label}</span>
              <span className="text-xs text-muted-foreground">{m.description}</span>
            </div>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
