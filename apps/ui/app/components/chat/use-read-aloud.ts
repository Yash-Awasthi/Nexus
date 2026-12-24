// SPDX-License-Identifier: Apache-2.0
import { useRef, useState } from "react";

/** Reads text with the server's voice, or the browser's when the server has none. */
export function useReadAloud() {
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speak = async (text: string) => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (speaking) {
      window.speechSynthesis?.cancel();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.slice(0, 2000) }),
      });
      const data = res.ok ? ((await res.json()) as { audio?: string | null }) : {};
      if (!data.audio) {
        const u = new SpeechSynthesisUtterance(text.slice(0, 2000));
        u.onend = u.onerror = () => setSpeaking(false);
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        return;
      }
      const audio = new Audio(data.audio);
      audioRef.current = audio;
      audio.onended = audio.onerror = () => setSpeaking(false);
      await audio.play();
    } catch {
      setSpeaking(false);
    }
  };

  return { speaking, speak };
}
