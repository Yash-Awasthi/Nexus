// SPDX-License-Identifier: Apache-2.0
import { useCallback, useState } from "react";

export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = useCallback((key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    });
  }, []);
  return { copied, copy };
}
