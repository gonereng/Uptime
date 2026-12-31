"use client";

import { Moon, Sun } from "lucide-react";
import { useT } from "../I18nProvider";

/** Switches between light and dark and remembers the choice in a cookie (no tracking, purely functional). */
export function ThemeToggle({ className = "icon-btn" }: { className?: string }) {
  const { t } = useT();
  function toggle() {
    const root = document.documentElement;
    const current =
      root.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <button type="button" className={className} onClick={toggle} aria-label={t("shell.theme")} title={t("shell.theme")}>
      <Sun size={17} className="theme-sun" aria-hidden />
      <Moon size={17} className="theme-moon" aria-hidden />
    </button>
  );
}
