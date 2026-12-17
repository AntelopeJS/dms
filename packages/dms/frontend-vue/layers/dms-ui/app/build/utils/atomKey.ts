/** An atom the Components canvas draws: the closed list a design system tunes, and the public atoms the blocks render. */
export type AtomName =
  | "button"
  | "badge"
  | "input"
  | "tabs"
  | "card"
  | "sidebar"
  | "nav"
  | "iconWell"
  | "surface"
  | "chart"
  | "status"
  | "kpi"
  | "table"
  | "segmented";

/** The key of an atom variant: `button:primary-solid`. */
export const atomKey = (atom: AtomName, variant: string): string =>
  `${atom}:${variant}`;
