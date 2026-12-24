// SPDX-License-Identifier: Apache-2.0
import { Mic, Square } from "lucide-react";
import { useCallback, useEffect } from "react";

import { ContextPicker } from "~/components/ContextPicker";
import { ContextPill, type MentionType } from "~/components/ContextPill";
import { AnswerSettingsMenu } from "~/components/chat/answer-settings";
import { type Mention } from "~/components/chat/types";
import { type AnswerSettings } from "~/components/chat/use-answer-settings";
import { useDictation } from "~/components/chat/use-dictation";
import { Button } from "~/components/ui/button";
import { useContextMention } from "~/hooks/useContextMention";
import { type CouncilMember } from "~/lib/council";

export function Composer({
  input,
  setInput,
  mentions,
  setMentions,
  taRef,
  active,
  settings,
  streaming,
  followUp,
  onSend,
  onStop,
  onEditCouncil,
}: {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  mentions: Mention[];
  setMentions: React.Dispatch<React.SetStateAction<Mention[]>>;
  taRef: React.RefObject<HTMLTextAreaElement | null>;
  active: CouncilMember[];
  settings: AnswerSettings;
  streaming: boolean;
  followUp: boolean;
  onSend: () => void;
  onStop: () => void;
  onEditCouncil: () => void;
}) {
  const mention = useContextMention();
  const { canDictate, listening, dictate } = useDictation(
    (text) => setInput((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text)),
    () => taRef.current?.focus(),
  );

  const onInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    mention.onTextareaChange(e);
    setInput(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  };

  // Sending empties the text without a change event, so the box has to be measured here.
  useEffect(() => {
    if (!input && taRef.current) taRef.current.style.height = "auto";
  }, [input, taRef]);

  const pickMention = useCallback(
    (label: string, value: string) => {
      setMentions((prev) => [
        ...prev,
        { type: (mention.mentionType ?? "file") as MentionType, label, value },
      ]);
      setInput((prev) => prev.replace(/@[^@\s]*$/, ""));
      mention.closePicker();
      taRef.current?.focus();
    },
    [mention],
  );

  return (
    <div className="shrink-0 border-t bg-background px-3 py-3 sm:px-6">
      <div className="relative mx-auto max-w-3xl">
        {mention.isOpen && <ContextPicker mention={mention} onSelect={pickMention} />}
        <div className="rounded-lg border bg-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
          {mentions.length > 0 && (
            <div className="flex flex-wrap gap-1 px-3 pt-2.5">
              {mentions.map((m, i) => (
                <ContextPill
                  key={`${m.value}-${i}`}
                  type={m.type}
                  label={m.label}
                  value={m.value}
                  onRemove={() => setMentions((prev) => prev.filter((_, j) => j !== i))}
                />
              ))}
            </div>
          )}
          <textarea
            ref={taRef}
            value={input}
            onChange={onInput}
            onKeyDown={(e) => {
              if (mention.onKeyDown(e)) return;
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            rows={1}
            aria-label="Your question"
            placeholder={followUp ? "Ask a follow-up" : "Type a question, or @ to add a file"}
            className="block max-h-[200px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 outline-none placeholder:text-muted-foreground"
          />
          <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
            <Button variant="ghost" size="sm" onClick={onEditCouncil} aria-label="Change models">
              {active.length} {active.length === 1 ? "model" : "models"}
            </Button>
            <AnswerSettingsMenu settings={settings} />
            <div className="ml-auto flex items-center gap-2">
              {canDictate && !streaming && (
                <Button
                  size="icon"
                  variant={listening ? "secondary" : "ghost"}
                  onClick={dictate}
                  aria-label={listening ? "Stop listening" : "Dictate"}
                  aria-pressed={listening}
                >
                  <Mic className={listening ? "text-destructive" : undefined} />
                </Button>
              )}
              {streaming ? (
                <Button variant="secondary" onClick={onStop}>
                  <Square className="fill-current" /> Stop
                </Button>
              ) : (
                <Button onClick={() => onSend()} disabled={!input.trim() || active.length === 0}>
                  Ask
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
