// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef } from "react";

/**
 * The fixed 3D backdrop of the home page. three.js loads only here, after first paint; without WebGL
 * the page keeps its plain background and nothing else changes.
 */
export function SceneCanvas() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let stopped = false;
    let dispose: (() => void) | null = null;
    void import("./council-scene")
      .then((m) => {
        if (stopped) return;
        dispose = m.mountCouncilScene(el, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
      })
      .catch(() => {
        // The chunk failed to load; the page reads the same without it.
      });
    return () => {
      stopped = true;
      dispose?.();
    };
  }, []);

  return <div ref={host} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" />;
}
