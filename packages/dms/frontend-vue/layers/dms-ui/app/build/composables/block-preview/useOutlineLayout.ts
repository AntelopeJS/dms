import { onMounted, reactive } from "vue";
import { z } from "zod";

/** `localStorage` key of the outline's folded sections. */
export const OUTLINE_SECTIONS_STORAGE_KEY = "dms-components-outline-sections";

const sectionsSchema = z.array(z.string()).catch([]);

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function storedSections(): string[] {
  const text = read(OUTLINE_SECTIONS_STORAGE_KEY);
  if (text === null) return [];
  try {
    return sectionsSchema.parse(JSON.parse(text));
  } catch {
    return [];
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The outline's folded sections as this browser keeps them for every mockup. */
export interface OutlineLayout {
  /** The sections folded to their header. */
  folded: Set<string>;
  toggle: (section: string) => void;
}

/**
 * Which sections of the outline are folded, kept in this browser for every
 * mockup and read once mounted, so the server render and the hydrating
 * browser draw the same outline. A value that cannot be read leaves them open.
 */
export function useOutlineLayout(): OutlineLayout {
  const folded = reactive(new Set<string>());
  onMounted(() => {
    for (const section of storedSections()) folded.add(section);
  });
  return {
    folded,
    toggle(section) {
      if (folded.has(section)) folded.delete(section);
      else folded.add(section);
      write(OUTLINE_SECTIONS_STORAGE_KEY, JSON.stringify([...folded]));
    },
  };
}
