// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from "react";

import { savePref } from "~/components/chat/types";
import { loadActiveSTM, saveActiveSTM, STM_MODULES, type STMModuleId } from "~/lib/stm";

/** How the models should answer: saved with the account, except what is private to this browser. */
export function useAnswerSettings() {
  const [activeSTM, setActiveSTM] = useState<STMModuleId[]>([]);
  const [mode, setMode] = useState("standard");
  const [templates, setTemplates] = useState<{ id: string; name: string }[]>([]);
  const [templateId, setTemplateId] = useState("");
  useEffect(() => {
    fetch("/api/v1/council/templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d: { templates?: { id: string; name: string }[] }) => setTemplates(d.templates ?? []))
      .catch(() => setTemplates([]));
  }, []);
  const [debate, setDebate] = useState(true);
  const [blind, setBlind] = useState(false);

  useEffect(() => {
    void fetch("/api/settings/preferences")
      .then((r) => (r.ok ? r.json() : {}))
      .then((p: { deliberationMode?: string; debateRound?: boolean }) => {
        if (p.deliberationMode) setMode(p.deliberationMode);
        if (typeof p.debateRound === "boolean") setDebate(p.debateRound);
      })
      .catch(() => undefined);
    setActiveSTM(loadActiveSTM());
    try {
      setBlind(localStorage.getItem("nexus_blind_review") === "1");
    } catch {
      /* per-viewer convenience only */
    }
  }, []);

  const toggleSTM = (id: STMModuleId) => {
    setActiveSTM((prev) => {
      const conflicts = STM_MODULES.find((m) => m.id === id)?.conflictsWith ?? [];
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev.filter((x) => !conflicts.includes(x)), id];
      saveActiveSTM(next);
      return next;
    });
  };

  const toggleBlind = (on: boolean) => {
    setBlind(on);
    try {
      localStorage.setItem("nexus_blind_review", on ? "1" : "0");
    } catch {
      /* per-viewer convenience only */
    }
  };

  return {
    mode,
    setMode: (next: string) => {
      setMode(next);
      void savePref({ deliberationMode: next });
    },
    debate,
    setDebate: (next: boolean) => {
      setDebate(next);
      void savePref({ debateRound: next });
    },
    blind,
    toggleBlind,
    templates,
    templateId,
    setTemplateId,
    activeSTM,
    toggleSTM,
  };
}

export type AnswerSettings = ReturnType<typeof useAnswerSettings>;
