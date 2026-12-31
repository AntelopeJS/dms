import { computed, ref, type Ref } from "vue";
import { mockupEndpoint, type MockupPageState } from "../../utils/mockup";
import {
  addresseesOf,
  countByTab,
  groupQuestions,
  parseQuestion,
  upsertQuestion,
  type MockupQuestion,
  type MockupQuestionDraft,
  type MockupQuestionLink,
  type MockupQuestionPatch,
  type MockupQuestionTab,
} from "../../utils/mockupQuestions";
import type { MockupFlows } from "./useMockupFlows";
import type { MockupSession } from "./useMockupSession";

interface QuestionsOptions {
  name: string;
  $authFetch: ReturnType<typeof useAuthFetch>["$authFetch"];
  /** The questions the mockup's stream keeps. */
  session: Pick<MockupSession, "questions">;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The flows a link names, and the Flows tab that shows one. */
  flows: Pick<MockupFlows, "all" | "open">;
  /** Opens a page of the mockup, on the Pages mode. */
  openPage: (page: string) => void;
}

/** What a link reads as: the title of the page or flow it names, or the id it named when the mockup no longer has it. */
export interface MockupQuestionTarget {
  title: string;
  kind: "page" | "flow";
  isMissing: boolean;
}

/**
 * The Questions tab: the mockup's questions for the customer, the tab,
 * search and addressee that filter them, the question being edited, and the
 * requests that add, change and remove one. A link reads the pages and
 * flows of now, so a renamed title shows and a removed page shows as gone.
 */
export function useMockupQuestions(options: QuestionsOptions) {
  const list = options.session.questions;
  const { processI18n } = useTranslation();
  const tab = ref<MockupQuestionTab>("open");
  const search = ref("");
  const addressee = ref<string>();
  const editing = ref<MockupQuestion | "new">();
  const hasFailed = ref(false);
  const questions = computed(() => list.value.questions);

  function endpoint(id?: number): string {
    return mockupEndpoint(
      options.name,
      id === undefined ? "/questions" : `/questions/${id}`,
    );
  }

  async function send(
    request: Promise<unknown>,
  ): Promise<MockupQuestion | undefined> {
    hasFailed.value = false;
    try {
      const saved = parseQuestion(await request);
      if (saved) {
        list.value = {
          ...list.value,
          questions: upsertQuestion(list.value.questions, saved),
        };
      }
      return saved;
    } catch {
      hasFailed.value = true;
      return undefined;
    }
  }

  function target(link: MockupQuestionLink): MockupQuestionTarget {
    if ("page" in link) {
      const page = options.pages.value.find(({ id }) => id === link.page);
      return page
        ? { kind: "page", title: processI18n(page.title), isMissing: false }
        : { kind: "page", title: link.page, isMissing: true };
    }
    const flow = options.flows.all.value.find(({ id }) => id === link.flow);
    return flow
      ? { kind: "flow", title: processI18n(flow.title), isMissing: false }
      : { kind: "flow", title: link.flow, isMissing: true };
  }

  return {
    tab,
    search,
    addressee,
    /** The question the form edits, `"new"` for a question to add, none while it is closed. */
    editing,
    /** Opens the form on `question`, or on a new question. */
    edit: (question: MockupQuestion | "new") => {
      editing.value = question;
    },
    hasFailed,
    questions,
    unreadable: computed(() => list.value.unreadable),
    counts: computed(() => countByTab(questions.value)),
    addressees: computed(() => addresseesOf(questions.value)),
    groups: computed(() =>
      groupQuestions(questions.value, tab.value, search.value, addressee.value),
    ),
    /** The pages and flows a question can be about, by title. */
    targets: computed(() => ({
      pages: options.pages.value.map(({ id, title }) => ({
        id,
        title: processI18n(title),
      })),
      flows: options.flows.all.value.map(({ id, title }) => ({
        id,
        title: processI18n(title),
      })),
    })),
    target,
    open: (link: MockupQuestionLink) => {
      if (target(link).isMissing) return;
      if ("page" in link) options.openPage(link.page);
      else options.flows.open(link.flow);
    },
    add: (draft: MockupQuestionDraft) =>
      send(options.$authFetch(endpoint(), { method: "POST", body: draft })),
    update: (id: number, patch: MockupQuestionPatch) =>
      send(options.$authFetch(endpoint(id), { method: "PATCH", body: patch })),
    remove: async (id: number): Promise<void> => {
      hasFailed.value = false;
      try {
        await options.$authFetch(endpoint(id), { method: "DELETE" });
        list.value = {
          ...list.value,
          questions: list.value.questions.filter(
            (question) => question.id !== id,
          ),
        };
      } catch {
        hasFailed.value = true;
      }
    },
  };
}

export type MockupQuestions = ReturnType<typeof useMockupQuestions>;
