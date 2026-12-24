// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from "react";

import { dictationSupported, startDictation } from "~/lib/dictation";

/** Speech to text for the question box; `append` receives each finished phrase. */
export function useDictation(append: (text: string) => void, onEnd: () => void) {
  const [canDictate, setCanDictate] = useState(false);
  const stopDictation = useRef<(() => void) | null>(null);
  const [listening, setListening] = useState(false);
  useEffect(() => setCanDictate(dictationSupported()), []);
  const dictate = () => {
    if (stopDictation.current) return stopDictation.current();
    stopDictation.current = startDictation(append, () => {
      stopDictation.current = null;
      setListening(false);
      onEnd();
    });
    setListening(Boolean(stopDictation.current));
  };
  return { canDictate, listening, dictate };
}
