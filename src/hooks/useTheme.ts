import { useCallback, useEffect, useState } from "react";

const KEY = "origo-theme";
type Theme = "light" | "dark";

/**
 * Light/dark theme for the signed-in area. The choice is kept in the browser and the `dark` class
 * is removed again on unmount, so the sign-in screen always keeps its own two-tone design.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const stored = window.localStorage.getItem(KEY);
    setTheme(stored === "dark" ? "dark" : "light");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    return () => document.documentElement.classList.remove("dark");
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      window.localStorage.setItem(KEY, next);
      return next;
    });
  }, []);

  return { theme, toggle };
}
