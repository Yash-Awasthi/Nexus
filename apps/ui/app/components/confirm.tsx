// SPDX-License-Identifier: Apache-2.0
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "~/components/ui/button";

interface Question {
  title: string;
  body: string;
  /** What the confirming button does, as a verb. */
  action: string;
  destructive?: boolean;
}

/**
 * `await confirm({...})` is true only when the user presses the action. Render the second value.
 *
 * The browser's own <dialog> traps focus and closes on Escape, so a page that only asks one question
 * does not load the dialog library for it.
 */
export function useConfirm(): [(q: Question) => Promise<boolean>, React.ReactNode] {
  const [question, setQuestion] = useState<Question | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<(ok: boolean) => void>(() => undefined);
  const id = useId();

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  const confirm = (q: Question) =>
    new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setQuestion(q);
    });
  const close = (ok: boolean) => {
    answer.current(ok);
    dialog.current?.close();
    setQuestion(null);
  };

  return [
    confirm,
    question && (
      <dialog
        key="confirm"
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        onCancel={() => close(false)}
        className="pointer-events-auto m-auto w-full max-w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-background p-5 text-foreground shadow-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-title`} className="font-semibold wrap-anywhere">
          {question.title}
        </h2>
        <p id={`${id}-body`} className="mt-2 text-sm wrap-anywhere text-muted-foreground">
          {question.body}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant={question.destructive === false ? "default" : "destructive"}
            onClick={() => close(true)}
          >
            {question.action}
          </Button>
        </div>
      </dialog>
    ),
  ];
}
