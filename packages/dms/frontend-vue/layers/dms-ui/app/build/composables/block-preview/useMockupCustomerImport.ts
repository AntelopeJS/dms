import {
  computed,
  ref,
  type Ref,
  shallowRef,
  type ShallowRef,
  watch,
} from "vue";
import {
  type CustomerAnswer,
  type CustomerComment,
  type CustomerQuestionAnswer,
  readComments,
} from "../../customer-file/customerComments";
import {
  type CustomerWords,
  type FetchedFeedback,
  fetchedWords,
  type ImportAnswer,
  importedComment,
} from "../../customer-file/customerImport";
import { mockupEndpoint } from "../../utils/mockup";
import type { PinCanvas } from "../../utils/mockupPins";
import { useStagingConnect } from "./useStagingConnect";

/** What an import did: where its words came from, how many comments it added, updated and knew already, how many answers it added to a conversation, how many comments the staging no longer holds, how many questions it answered and how many answers to them it knew already, then the comments on a page the mockup no longer has, the answers on a comment it no longer has and the answers to a question it no longer has. */
export interface CustomerImportReport {
  source: "mail" | "staging";
  added: number;
  updated: number;
  answered: number;
  unchanged: number;
  withdrawn: number;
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
  withdrawn: [],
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
    /** Imports `sent` and `answered`; `staging` says they are every comment and answer of the staging, so one fetched before that they lack was deleted there. */
    notes(
      sent: readonly CustomerComment[],
      answered: readonly CustomerAnswer[],
      staging = false,
    ): Promise<ImportAnswer> {
      if (!staging && !sent.length && !answered.length) {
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
            ...(staging && { staging }),
          },
        },
      );
    },
    staging(): Promise<{ feedback: FetchedFeedback[] }> {
      return $authFetch(mockupEndpoint(name, "/staging/feedback"));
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

/** Sends `words` through `requests` and counts what became of them. */
async function importedReport(
  requests: ReturnType<typeof useImportRequests>,
  words: CustomerWords,
  source: CustomerImportReport["source"],
): Promise<CustomerImportReport> {
  const { comments: sent, answers: answered, questions: given } = words;
  const [answer, toQuestions] = await Promise.all([
    requests.notes(sent, answered, source === "staging"),
    requests.questionAnswers(given),
  ]);
  const missing = new Set(answer.missing);
  const missingQuestions = new Set(toQuestions.missing);
  return {
    source,
    added: answer.added.length,
    updated: answer.updated.length,
    answered: answer.answered.length,
    unchanged: answer.unchanged.length,
    withdrawn: answer.withdrawn.length,
    questionsAnswered: toQuestions.answered.length,
    questionsUnchanged: toQuestions.unchanged.length,
    missing: sent.filter((comment) => missing.has(comment.id)),
    missingAnswers: answered.filter((entry) => missing.has(entry.id)),
    missingQuestions: given.filter((entry) =>
      missingQuestions.has(entry.question),
    ),
  };
}

/**
 * The staging's side of the import: `hasStaging`, whether `studio.stagingUrl`
 * is set, which shows the Studio's Get the staging comments, false until the
 * server said so; `staging`, the Connect a staging window; and
 * `fetchStaging`, which imports every comment, reply and answer the staging's
 * members wrote and reports it in `report`, as an import of a mail. A fetch
 * that fails offers to change the staging.
 */
function useStagingFetch(
  name: string,
  requests: ReturnType<typeof useImportRequests>,
  {
    isOpen,
    isImporting,
    report,
  }: {
    isOpen: Ref<boolean>;
    isImporting: Ref<boolean>;
    report: ShallowRef<CustomerImportReport | undefined>;
  },
) {
  const presenter = useApiErrorPresenter();
  const staging = useStagingConnect(name);
  const changeStaging = {
    labelKey: "dms.mockup.staging_connect.change",
    onSelect: () => staging.open(),
  };

  async function fetchStaging(): Promise<void> {
    if (isImporting.value) return;
    isImporting.value = true;
    try {
      const fetched = await requests.staging().catch((error: unknown) => {
        presenter.presentError(error, {
          fallbackKey: "dms.mockup.customer_import.staging_failed",
          actions: [changeStaging],
        });
      });
      if (!fetched) return;
      report.value = await importedReport(
        requests,
        fetchedWords(fetched.feedback),
        "staging",
      );
      isOpen.value = true;
    } catch (error) {
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.customer_import.staging_failed",
      });
    } finally {
      isImporting.value = false;
    }
  }

  return { hasStaging: staging.isSet, staging, fetchStaging };
}

/**
 * The viewer's import of a customer's comments, from the text of a mail or
 * the file attached to it. Each comes back as a note the team can hand to the
 * AI, pinned where the customer put it, and each answer to the team's replies
 * joins the conversation on its comment. Each answer to a question goes to
 * the question it names by id, to process. The text comes from outside, so
 * nothing of it is sent unless all of it is what the file writes, for this
 * mockup: `problem` says in words why it is not. `fetchStaging` imports the
 * same way every comment, reply and answer the staging's members wrote, once
 * `hasStaging` says the staging is configured.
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
    const words = {
      comments: comments.value,
      answers: answers.value,
      questions: questions.value,
    };
    const pasted = text.value;
    const count =
      words.comments.length + words.answers.length + words.questions.length;
    if (count === 0 || isImporting.value) return;
    isImporting.value = true;
    try {
      const done = await importedReport(requests, words, "mail");
      if (text.value !== pasted) return;
      report.value = done;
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
    ...useStagingFetch(name, requests, { isOpen, isImporting, report }),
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
