// SPDX-License-Identifier: Apache-2.0
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Theme = "light" | "dark";
type Mode = Theme | "system";

/** The accents `app.css` defines, default first. */
export const ACCENTS = [
  { id: "blue", label: "Blue" },
  { id: "mono", label: "Black and white" },
  { id: "orange", label: "Orange" },
  { id: "pink", label: "Pink" },
] as const;
type Accent = (typeof ACCENTS)[number]["id"];

interface ThemeContextType {
  /** What is on screen now. */
  theme: Theme;
  /** What was chosen; "system" follows the device. */
  mode: Mode;
  setMode: (m: Mode) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

const saved = (key: string) => (typeof window === "undefined" ? null : localStorage.getItem(key));

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The inline script in root.tsx already applied the saved choices.
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" && !document.documentElement.classList.contains("dark")
      ? "light"
      : "dark",
  );
  const [mode, setModeState] = useState<Mode>(() => {
    const value = saved("nexus_theme");
    return !value || value === "system" ? "system" : value === "light" ? "light" : "dark";
  });
  const [accent, setAccentState] = useState<Accent>(
    () => ACCENTS.find((a) => a.id === saved("nexus_accent"))?.id ?? "blue",
  );

  useEffect(() => {
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const next = mode === "system" ? (device.matches ? "dark" : "light") : mode;
      setTheme(next);
      document.documentElement.classList.toggle("dark", next === "dark");
    };
    apply();
    if (mode !== "system") return;
    device.addEventListener("change", apply);
    return () => device.removeEventListener("change", apply);
  }, [mode]);

  const setMode = (m: Mode) => {
    localStorage.setItem("nexus_theme", m);
    setModeState(m);
  };
  const setAccent = (a: Accent) => {
    localStorage.setItem("nexus_accent", a);
    document.documentElement.dataset.accent = a;
    setAccentState(a);
  };
  const toggleTheme = () => setMode(theme === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, mode, setMode, accent, setAccent, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
