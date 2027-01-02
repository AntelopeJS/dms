import { computed, onScopeDispose, ref, type Ref, watch } from "vue";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  fileTargets,
  parseAnswer,
  parseComment,
  parseQuestionAnswer,
} from "../customerComments";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import type { CustomerFileData } from "../customerFile";
import { isJsonValue } from "../../utils/json";
import {
  type CustomerLive,
  LIVE_MESSAGE,
  type LiveFeedback,
  type LiveList,
  type LiveOwnChange,
} from "../customerLive";
import { tellStudio } from "./live";

const ID_BYTES = 8;

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ID_BYTES));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function parseKept<Entry>(
  kept: string | null,
  parse: (entry: JsonValue) => Entry | undefined,
): Entry[] {
  if (kept === null) return [];
  try {
    const entries: unknown = JSON.parse(kept);
    if (!isJsonValue(entries) || !Array.isArray(entries)) return [];
    return entries
      .map((entry) => parse(entry))
      .filter((entry) => entry !== undefined);
  } catch {
    return [];
  }
}

const isWritten = (entry: { text: string }) => entry.text.trim() !== "";

/** Where a list of entries is kept, as the JSON of those written: the browser, for a file; the Studio, for a file shown live on the staging. */
interface KeptStore {
  read: () => string | null;
  write: (kept: string) => void;
  /** Calls `onChange` each time another tab of the file keeps the list; answers how to stop. */
  follow?: (onChange: () => void) => () => void;
}

/** The browser's storage, under `key`, which every tab of the file shares. */
function browserStore(key: string): KeptStore {
  return {
    read: () => localStorage.getItem(key),
    write: (kept) => localStorage.setItem(key, kept),
    follow: (onChange) => {
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) onChange();
      };
      addEventListener("storage", onStorage);
      return () => removeEventListener("storage", onStorage);
    },
  };
}

/** The Studio a live file is shown in, which starts it with `entries` and saves `list` at each change. */
function studioStore(list: LiveList, entries: readonly object[]): KeptStore {
  return {
    read: () => JSON.stringify(entries),
    write: (kept) => {
      const written: unknown = JSON.parse(kept);
      if (isJsonValue(written) && Array.isArray(written)) {
        tellStudio({
          type: LIVE_MESSAGE,
          kind: "save",
          list,
          entries: written,
        });
      }
    },
  };
}

/**
 * The entries `store` keeps, each read by `parse`, kept at each change of
 * those `written` and read again when another tab of the file keeps them.
 * `isKept` turns false once the browser refuses to keep them.
 */
function useKeptList<Entry extends { text: string }>(
  store: KeptStore,
  parse: (entry: JsonValue) => Entry | undefined,
  isKept: Ref<boolean>,
) {
  function read(): Entry[] {
    try {
      return parseKept(store.read(), parse);
    } catch {
      isKept.value = false;
      return [];
    }
  }

  const entries: Ref<Entry[]> = ref([]);
  entries.value = read();
  const written = computed(() => entries.value.filter(isWritten));

  watch(
    () => JSON.stringify(written.value),
    (kept) => {
      try {
        store.write(kept);
        isKept.value = true;
      } catch {
        isKept.value = false;
      }
    },
    { flush: "sync" },
  );

  const stop = store.follow?.(() => {
    const drafts = entries.value.filter((entry) => !isWritten(entry));
    entries.value = [...read(), ...drafts];
  });
  if (stop) onScopeDispose(stop);

  return { entries, written };
}

/** `entries` with `change` taken in, each entry named by `keyOf`. */
function changed<Entry>(
  entries: Ref<Entry[]>,
  change: LiveOwnChange | undefined,
  parse: (entry: JsonValue) => Entry | undefined,
  keyOf: (entry: Entry) => string,
): void {
  if (!change) return;
  const set = new Map(
    change.set.flatMap((raw) => {
      const entry = parse(raw);
      return entry ? [[keyOf(entry), entry] as const] : [];
    }),
  );
  const gone = new Set(change.gone);
  const kept = entries.value.flatMap((entry) => {
    const key = keyOf(entry);
    if (gone.has(key)) return [];
    const next = set.get(key);
    set.delete(key);
    return [next ?? entry];
  });
  entries.value = [...kept, ...set.values()];
}

/**
 * The comments the customer writes, their answers to the replies of the team
 * and to the questions, kept in the browser at each change so a reload, or a
 * browser closed and opened again, loses none. `written` are the comments
 * with a text: one just pinned has none yet, and is not kept. A conversation
 * and a question take one answer per file, gone once its text is. Each
 * carries when the customer last changed it, so the Studio keeps the newest
 * whichever mail comes in last. Two tabs of the file hold the same ones.
 * `isKept` turns false once the browser refuses to keep them, as one set to
 * block storage does. A file shown `live` on the staging Studio starts with
 * the member's own, and hands each change to the Studio, which saves it.
 */
export function useKeptComments(
  file: Pick<CustomerFileData, "id" | "pages" | "conversations" | "questions">,
  live?: CustomerLive,
) {
  const { pages, conversations, questions } = fileTargets(file);
  for (const { id } of live?.others.comments ?? []) conversations.add(id);
  const isKept = ref(true);
  const storeOf = (
    list: LiveList,
    key: string,
    entries: readonly object[] = [],
  ) => (live ? studioStore(list, entries) : browserStore(`${key}:${file.id}`));
  const { entries: comments, written } = useKeptList<CustomerComment>(
    storeOf("comments", "dms-studio-comments", live?.comments),
    (entry) => {
      const comment = parseComment(entry);
      return comment && pages.has(comment.page) ? comment : undefined;
    },
    isKept,
  );
  const { entries: answers } = useKeptList<CustomerAnswer>(
    storeOf("answers", "dms-studio-answers", live?.answers),
    (entry) => {
      const answer = parseAnswer(entry);
      return answer && conversations.has(answer.comment) ? answer : undefined;
    },
    isKept,
  );
  const { entries: questionAnswers } = useKeptList<CustomerQuestionAnswer>(
    storeOf("questions", "dms-studio-questions", live?.questions),
    (entry) => {
      const answer = parseQuestionAnswer(entry);
      return answer && questions.has(answer.question) ? answer : undefined;
    },
    isKept,
  );

  return {
    comments,
    written,
    answers,
    questionAnswers,
    isKept,
    /** Takes in the member's own words that changed elsewhere, on a file shown live: each entry the change sets is written over or added, each it names gone is removed, and the others stay as the member left them. */
    apply(own: LiveFeedback["own"]): void {
      changed(comments, own.comments, parseComment, ({ id }) => id);
      changed(answers, own.answers, parseAnswer, ({ id }) => id);
      changed(questionAnswers, own.questions, parseQuestionAnswer, (entry) =>
        String(entry.question),
      );
    },
    /** Pins a comment with no text yet, and answers its id. */
    add(place: Pick<CustomerComment, "page" | "x" | "y">): string {
      const id = newId();
      comments.value.push({ id, ...place, text: "" });
      return id;
    },
    write: (id: string, text: string): void => {
      const comment = comments.value.find((entry) => entry.id === id);
      if (comment)
        Object.assign(comment, { text, at: new Date().toISOString() });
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
    /** Writes the answer to the conversation `comment`, dated now; an empty one goes. */
    answer: (comment: string, text: string): void => {
      const known = answers.value.find((entry) => entry.comment === comment);
      const at = new Date().toISOString();
      if (!isWritten({ text })) {
        answers.value = answers.value.filter((entry) => entry !== known);
      } else if (known) Object.assign(known, { text, at });
      else answers.value.push({ id: newId(), comment, text, at });
    },
    /** Writes the answer to the question `question`, dated now; an empty one goes. */
    answerQuestion: (question: number, text: string): void => {
      const known = questionAnswers.value.find(
        (entry) => entry.question === question,
      );
      const at = new Date().toISOString();
      if (!isWritten({ text })) {
        questionAnswers.value = questionAnswers.value.filter(
          (entry) => entry !== known,
        );
      } else if (known) Object.assign(known, { text, at });
      else questionAnswers.value.push({ question, text, at });
    },
  };
}
