import { computed, onScopeDispose, ref, watch } from "vue";
import { type CustomerComment, parseComment } from "../customerComments";
import type { CustomerFileData } from "../customerFile";
import { isJsonValue } from "../../utils/json";

const storageKey = (file: string) => `dms-studio-comments:${file}`;

const ID_BYTES = 8;

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function parseKept(
  kept: string | null,
  pages: ReadonlySet<string>,
): CustomerComment[] {
  if (kept === null) return [];
  try {
    const entries: unknown = JSON.parse(kept);
    if (!isJsonValue(entries) || !Array.isArray(entries)) return [];
    return entries
      .map((entry) => parseComment(entry))
      .filter((comment) => comment !== undefined)
      .filter((comment) => pages.has(comment.page));
  } catch {
    return [];
  }
}

const isWritten = (comment: CustomerComment) => comment.text.trim() !== "";

/**
 * The comments the customer writes, kept in the browser at each change so a
 * reload loses none. `written` are those with a text: one just pinned has
 * none yet, and is not kept. Two tabs of the file hold the same ones. `isKept` turns
 * false once the browser refuses to keep them, as one set to block storage
 * does.
 */
export function useKeptComments(file: Pick<CustomerFileData, "id" | "pages">) {
  const key = storageKey(file.id);
  const pages = new Set(file.pages.map(({ id }) => id));
  const isKept = ref(true);

  function read(): CustomerComment[] {
    try {
      return parseKept(localStorage.getItem(key), pages);
    } catch {
      isKept.value = false;
      return [];
    }
  }

  const comments = ref(read());
  const written = computed(() => comments.value.filter(isWritten));

  watch(
    () => JSON.stringify(written.value),
    (kept) => {
      try {
        localStorage.setItem(key, kept);
        isKept.value = true;
      } catch {
        isKept.value = false;
      }
    },
    { flush: "sync" },
  );

  function onStorage(event: StorageEvent): void {
    if (event.key !== key) return;
    const drafts = comments.value.filter((comment) => !isWritten(comment));
    comments.value = [...read(), ...drafts];
  }
  addEventListener("storage", onStorage);
  onScopeDispose(() => removeEventListener("storage", onStorage));

  return {
    comments,
    written,
    isKept,
    /** Pins a comment with no text yet, and answers its id. */
    add(place: Pick<CustomerComment, "page" | "x" | "y">): string {
      const id = newId();
      comments.value.push({ id, ...place, text: "" });
      return id;
    },
    write: (id: string, text: string): void => {
      const comment = comments.value.find((entry) => entry.id === id);
      if (comment) comment.text = text;
    },
    remove: (id: string): void => {
      comments.value = comments.value.filter((comment) => comment.id !== id);
    },
    /** Removes the comment when nothing was written in it. */
    settle(id: string): void {
      comments.value = comments.value.filter(
        (comment) => comment.id !== id || isWritten(comment),
      );
    },
  };
}
