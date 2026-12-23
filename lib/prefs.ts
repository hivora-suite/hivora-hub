/** Per-browser preferences (language, theme, sheet width). Storage may be unavailable. */
export type PrefKey = "lang" | "theme" | "nav.projects" | "planning.view" | "gantt.zoom" | "nav.folded" | `sheet.${string}`;

export function readPref(key: PrefKey): string | null {
  try {
    return localStorage.getItem(`hivora-hub.${key}`);
  } catch {
    return null;
  }
}

export function writePref(key: PrefKey, value: string) {
  try {
    localStorage.setItem(`hivora-hub.${key}`, value);
  } catch {
    /* private mode: preference lasts for this page only */
  }
}
