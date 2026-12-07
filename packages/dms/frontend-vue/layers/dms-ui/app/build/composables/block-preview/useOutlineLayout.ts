import { onMounted, reactive, ref, type Ref } from "vue";
import { z } from "zod";

/** `localStorage` key of the outline's folded sections. */
export const OUTLINE_SECTIONS_STORAGE_KEY = "dms-components-outline-sections";
/** `localStorage` key of the outline's width, in pixels. */
export const OUTLINE_WIDTH_STORAGE_KEY = "dms-components-outline-width";
/** The outline's width bounds and the width it starts at, in pixels. */
export const OUTLINE_WIDTH = { min: 220, max: 360, initial: 256 } as const;

const sectionsSchema = z.array(z.string()).catch([]);

const clampWidth = (width: number): number =>
  Math.round(Math.max(OUTLINE_WIDTH.min, Math.min(OUTLINE_WIDTH.max, width)));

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

/** The outline's layout as this browser keeps it for every mockup. */
export interface OutlineLayout {
  /** The sections folded to their header. */
  folded: Set<string>;
  width: Readonly<Ref<number>>;
  toggle: (section: string) => void;
  /** Sets the width within {@link OUTLINE_WIDTH}; `isFinal` keeps it, as at the end of a drag. */
  resize: (width: number, isFinal: boolean) => void;
}

/**
 * Which sections of the outline are folded and how wide it is, kept in this
 * browser for every mockup and read once mounted, so the server render and
 * the hydrating browser draw the same outline. A value that cannot be read
 * leaves the default.
 */
export function useOutlineLayout(): OutlineLayout {
  const folded = reactive(new Set<string>());
  const width = ref<number>(OUTLINE_WIDTH.initial);
  onMounted(() => {
    for (const section of storedSections()) folded.add(section);
    const storedWidth = Number(read(OUTLINE_WIDTH_STORAGE_KEY));
    if (storedWidth) width.value = clampWidth(storedWidth);
  });
  return {
    folded,
    width,
    toggle(section) {
      if (folded.has(section)) folded.delete(section);
      else folded.add(section);
      write(OUTLINE_SECTIONS_STORAGE_KEY, JSON.stringify([...folded]));
    },
    resize(next, isFinal) {
      width.value = clampWidth(next);
      if (isFinal) write(OUTLINE_WIDTH_STORAGE_KEY, String(width.value));
    },
  };
}
