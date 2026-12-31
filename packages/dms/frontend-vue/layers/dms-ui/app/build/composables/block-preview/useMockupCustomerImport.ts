import { computed, ref, type Ref, shallowRef, watch } from "vue";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  readComments,
} from "../../customer-file/customerComments";
import {
  type ImportAnswer,
  importedComment,
} from "../../customer-file/customerImport";
import { mockupEndpoint } from "../../utils/mockup";
import type { PinCanvas } from "../../utils/mockupPins";

/** What an import did: how many comments it added, updated and knew already, how many answers it added to a conversation, how many questions it answered and how many answers to them it knew already, then the comments on a page the mockup no longer has, the answers on a comment it no longer has and the answers to a question it no longer has. */
export interface CustomerImportReport {
  added: number;
  updated: number;
  answered: number;
  unchanged: number;
  questionsAnswered: number;
  questionsUnchanged: number;
  missing: CustomerComment[];
  missingAnswers: CustomerAnswer[];
  missingQuestions: CustomerQuestionAnswer[];
}

/** What the import of the answers to questions answers, by question id. */
interface QuestionsImportAnswer {
  answered: number[];
  unchanged: number[];
  missing: number[];
}

const NOTHING_IMPORTED: ImportAnswer = {
  added: [],
  updated: [],
  unchanged: [],
  answered: [],
  missing: [],
};

const NO_QUESTION_ANSWERED: QuestionsImportAnswer = {
  answered: [],
  unchanged: [],
  missing: [],
};

/** The requests an import sends: the comments and the answers to the team's replies as notes, and the answers to the questions. */
function useImportRequests(
  name: string,
  canvases: Readonly<Ref<readonly PinCanvas[]>>,
) {
  const { $authFetch } = useAuthFetch();
  return {
    notes(
      sent: readonly CustomerComment[],
      answered: readonly CustomerAnswer[],
    ): Promise<ImportAnswer> {
      if (!sent.length && !answered.length) {
        return Promise.resolve(NOTHING_IMPORTED);
      }
      return $authFetch<ImportAnswer>(
        mockupEndpoint(name, "/annotations/import"),
        {
          method: "POST",
          body: {
            comments: sent.map((comment) =>
              importedComment(comment, canvases.value),
            ),
            ...(answered.length > 0 && { answers: answered }),
          },
        },
      );
    },
    questionAnswers(
      given: readonly CustomerQuestionAnswer[],
    ): Promise<QuestionsImportAnswer> {
      if (!given.length) return Promise.resolve(NO_QUESTION_ANSWERED);
      return $authFetch<QuestionsImportAnswer>(
        mockupEndpoint(name, "/questions/answers"),
        { method: "POST", body: { answers: given } },
      );
    },
  };
}

/**
 * The viewer's import of a customer's comments, from the text of a mail or
 * the file attached to it. Each comes back as a note the team can hand to the
 * AI, pinned where the customer put it, and each answer to the team's replies
 * joins the conversation on its comment. Each answer to a question goes to
 * the question it names by id, to process. The text comes from outside, so
 * nothing of it is sent unless all of it is what the file writes, for this
 * mockup: `problem` says in words why it is not.
 */
export function useMockupCustomerImport(
  name: string,
  canvases: Readonly<Ref<readonly PinCanvas[]>>,
) {
  const { t } = useI18n();
  const requests = useImportRequests(name, canvases);
  const presenter = useApiErrorPresenter();
  const isOpen = ref(false);
  const text = ref("");
  const isImporting = ref(false);
  const report = shallowRef<CustomerImportReport>();
  watch(isOpen, (isShown) => {
    if (isShown || isImporting.value) return;
    text.value = "";
    report.value = undefined;
  });
  watch(text, () => {
    report.value = undefined;
  });

  const reading = computed(() =>
    text.value.trim() ? readComments(text.value) : undefined,
  );
  const isOurs = computed(
    () => reading.value?.ok === true && reading.value.mockup === name,
  );
  const comments = computed(() =>
    reading.value?.ok && isOurs.value ? reading.value.comments : [],
  );
  const answers = computed(() =>
    reading.value?.ok && isOurs.value ? reading.value.answers : [],
  );
  const questions = computed(() =>
    reading.value?.ok && isOurs.value ? reading.value.questions : [],
  );
  const problem = computed(() => {
    const read = reading.value;
    if (!read) return undefined;
    if (!read.ok) return t(`dms.mockup.customer_import.${read.reason}`);
    return read.mockup === name
      ? undefined
      : t("dms.mockup.customer_import.other_mockup", { mockup: read.mockup });
  });

  function presentFailure(
    error: Parameters<typeof presenter.presentError>[0],
  ): void {
    presenter.presentError(error, {
      fallbackKey: "dms.mockup.customer_import.failed",
    });
  }

  async function run(): Promise<void> {
    const sent = comments.value;
    const answered = answers.value;
    const given = questions.value;
    const pasted = text.value;
    if (sent.length + answered.length + given.length === 0) return;
    if (isImporting.value) return;
    isImporting.value = true;
    try {
      const [answer, toQuestions] = await Promise.all([
        requests.notes(sent, answered),
        requests.questionAnswers(given),
      ]);
      if (text.value !== pasted) return;
      const missing = new Set(answer.missing);
      const missingQuestions = new Set(toQuestions.missing);
      report.value = {
        added: answer.added.length,
        updated: answer.updated.length,
        answered: answer.answered.length,
        unchanged: answer.unchanged.length,
        questionsAnswered: toQuestions.answered.length,
        questionsUnchanged: toQuestions.unchanged.length,
        missing: sent.filter((comment) => missing.has(comment.id)),
        missingAnswers: answered.filter((entry) => missing.has(entry.id)),
        missingQuestions: given.filter((entry) =>
          missingQuestions.has(entry.question),
        ),
      };
      isOpen.value = true;
    } catch (error) {
      presentFailure(error);
    } finally {
      isImporting.value = false;
    }
  }

  return {
    isOpen,
    text,
    comments,
    answers,
    questions,
    problem,
    isImporting,
    report,
    run,
    /** Reads the file a customer attached in place of the text. */
    async drop([file]: readonly File[]): Promise<void> {
      if (!file) return;
      try {
        text.value = await file.text();
      } catch (error) {
        presentFailure(error);
      }
    },
  };
}

export type MockupCustomerImport = ReturnType<typeof useMockupCustomerImport>;
