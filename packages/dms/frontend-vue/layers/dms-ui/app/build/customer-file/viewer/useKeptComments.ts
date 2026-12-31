import { computed, onScopeDispose, ref, type Ref, watch } from "vue";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  parseAnswer,
  parseComment,
  parseQuestionAnswer,
} from "../customerComments";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import type { CustomerFileData } from "../customerFile";
import { isJsonValue } from "../../utils/json";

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

/**
 * The entries kept in the browser under `key`, each read by `parse`, kept at
 * each change of those `written` and read again when another tab of the file
 * keeps them. `isKept` turns false once the browser refuses to keep them.
 */
function useKeptList<Entry extends { text: string }>(
  key: string,
  parse: (entry: JsonValue) => Entry | undefined,
  isKept: Ref<boolean>,
) {
  function read(): Entry[] {
    try {
      return parseKept(localStorage.getItem(key), parse);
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
    const drafts = entries.value.filter((entry) => !isWritten(entry));
    entries.value = [...read(), ...drafts];
  }
  addEventListener("storage", onStorage);
  onScopeDispose(() => removeEventListener("storage", onStorage));

  return { entries, written };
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
 * block storage does.
 */
export function useKeptComments(
  file: Pick<CustomerFileData, "id" | "pages" | "conversations" | "questions">,
) {
  const pages = new Set(
    file.pages.flatMap(({ id, states = [] }) => [
      id,
      ...states.map((state) => state.id),
    ]),
  );
  const conversations = new Set(file.conversations.map(({ id }) => id));
  const questions = new Set(
    file.questions.flatMap(({ id, status }) => (status === "open" ? [id] : [])),
  );
  const isKept = ref(true);
  const { entries: comments, written } = useKeptList<CustomerComment>(
    `dms-studio-comments:${file.id}`,
    (entry) => {
      const comment = parseComment(entry);
      return comment && pages.has(comment.page) ? comment : undefined;
    },
    isKept,
  );
  const { entries: answers } = useKeptList<CustomerAnswer>(
    `dms-studio-answers:${file.id}`,
    (entry) => {
      const answer = parseAnswer(entry);
      return answer && conversations.has(answer.comment) ? answer : undefined;
    },
    isKept,
  );
  const { entries: questionAnswers } = useKeptList<CustomerQuestionAnswer>(
    `dms-studio-questions:${file.id}`,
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
