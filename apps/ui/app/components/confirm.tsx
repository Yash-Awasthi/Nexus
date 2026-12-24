// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

interface Question {
  title: string;
  body: string;
  /** What the confirming button does, as a verb. */
  action: string;
  destructive?: boolean;
}

/** `await confirm({...})` is true only when the user presses the action. Render the second value. */
export function useConfirm(): [(q: Question) => Promise<boolean>, React.ReactNode] {
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const answer = useRef<(ok: boolean) => void>(() => undefined);

  const confirm = (q: Question) =>
    new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setQuestion(q);
      setOpen(true);
    });
  const close = (ok: boolean) => {
    setOpen(false);
    answer.current(ok);
  };

  return [
    confirm,
    <Dialog key="confirm" open={open} onOpenChange={(next) => !next && close(false)}>
      <DialogContent showCloseButton={false} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{question?.title}</DialogTitle>
          <DialogDescription>{question?.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            variant={question?.destructive === false ? "default" : "destructive"}
            onClick={() => close(true)}
          >
            {question?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  ];
}
