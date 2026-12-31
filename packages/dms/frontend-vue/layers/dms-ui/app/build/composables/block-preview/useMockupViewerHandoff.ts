import type { Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import {
  MOCKUP_SKILL_COMMAND,
  type Translate,
} from "../../mockups/createPrompt";
import { mockupCommand, mockupReference } from "../../mockups/ownAgent";
import { flowSteps, type MockupFlow } from "../../utils/mockupFlows";
import { pagesToBuild } from "../../utils/mockupFrame";
import { nodeLabel } from "../../utils/mockupOutline";
import { layoutPathOf, nodeAt } from "../../utils/mockupSpec";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import { useAssistantActions } from "./useAssistantActions";
import { useMockupAgentPanel } from "./useMockupAgentPanel";
import { useMockupAssistantRuns } from "./useMockupAssistantRuns";
import type { MockupCatalog } from "./useMockupCatalog";
import {
  useMockupHandoff,
  type MockupHandoffRequest,
} from "./useMockupHandoff";

interface ViewerHandoffOptions {
  name: string;
  /** The mockup's title as the viewer shows it now. */
  title: () => string;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  currentPage: Readonly<Ref<MockupPageState | undefined>>;
  /** Every page of the mockup, in the spec's order. */
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  catalog: MockupCatalog;
  isOverview: Readonly<Ref<boolean>>;
  /** The request that draws the mockup, when it was just created without the assistant. */
  ownAgentDraft?: string;
}

/** The steps of `flow` that name a page or a state the mockup no longer has, as a prompt lists them. */
function brokenSteps(t: Translate, flow: MockupFlow): string {
  return flowSteps(flow)
    .flatMap(({ missing, text, page, state }) => {
      if (missing === undefined) return [];
      return missing === "page"
        ? [t("dms.mockup.flows.review_page", { text, page })]
        : [
            t("dms.mockup.flows.review_state", {
              text,
              page,
              state: state ?? "",
            }),
          ];
    })
    .join(" ");
}

/**
 * What the viewer asks of the DMS assistant: resolve the open comments of the
 * page on screen or of every page, write a block's custom zone, write the
 * flows the mockup lacks, and fix a flow to review. Each is a
 * request to the handoff, and the runs follow the assistant's answers. The
 * prompt that builds the mockup, to copy, names the pages it builds when the
 * mockup is of an existing app; the build page hands a build over itself
 * (`useMockupBuild`).
 */
export function useMockupViewerHandoff(options: ViewerHandoffOptions) {
  const { t } = useI18n();
  const handoff = useMockupHandoff({
    mockup: options.name,
    title: options.title,
    command: (mockup, request) =>
      mockupCommand(t, mockup, request, options.pages.value),
  });
  const runs = useMockupAssistantRuns(options.name);
  const assistant = useAssistantActions();

  function blockOf(pointer: string) {
    const spec = options.spec.value;
    const node = spec ? nodeAt(spec, pointer) : undefined;
    const page = options.currentPage.value;
    if (!node || !page || !spec) return undefined;
    const label = nodeLabel(node, options.catalog.byType.value);
    const values = {
      mockup: options.name,
      page: page.title,
      label,
    };
    return {
      source: "custom-zone" as const,
      prompt: t("dms.mockup.prompt_custom_zone", values),
      block: {
        mockup: options.name,
        page: page.id,
        path: layoutPathOf(spec, pointer) ?? "",
        type: node.type,
      },
    };
  }

  function buildRequest(): Extract<MockupHandoffRequest, { source: "build" }> {
    const built = pagesToBuild(options.pages.value)
      ? undefined
      : options.currentPage.value?.built;
    return {
      source: "build",
      ...(built?.kind === "copy" &&
        built.ref !== undefined && { target: { pageRef: built.ref } }),
    };
  }

  function commandOf(source: "build" | "resolve-comments"): string {
    return handoff.commandOf(source === "build" ? buildRequest() : { source });
  }

  function plan(prompt: string): void {
    if (assistant.value) {
      assistant.value.startConversation(prompt, { mode: "plan", send: true });
      return;
    }
    handoff.fallback.value = { prompt: `${MOCKUP_SKILL_COMMAND} ${prompt}` };
  }

  return {
    handoff,
    runs,
    ...useMockupAgentPanel({
      handoff,
      commandOf,
      viewedPage: options.currentPage,
      isOverview: options.isOverview,
      draft: options.ownAgentDraft,
    }),
    /** Asks the assistant to build the custom zone of the block at the spec's `pointer`. */
    handOff: (pointer: string): void => {
      const request = blockOf(pointer);
      if (request) handoff.request(request);
    },
    /** Asks for the mockup's design system from a logo: typed, unsent, in a new conversation of the assistant, or shown to copy with a note to attach the logo. */
    designFromLogo: (): void => {
      const prompt = t("dms.mockup.design_system.logo_prompt", {
        mockup: options.name,
      });
      if (assistant.value) {
        assistant.value.startConversation(prompt);
        return;
      }
      handoff.fallback.value = {
        prompt,
        note: t("dms.mockup.design_system.logo_prompt_attach"),
      };
    },
    /** Asks for the flows the mockup lacks: the assistant lists them by role and writes those the user says yes to. */
    completeFlows: (): void => {
      plan(
        t("dms.mockup.flows.complete_prompt", {
          name: mockupReference(t, handoff.mockup()),
        }),
      );
    },
    /** Asks for a fix of the flow at `index` of the spec, which is to review: the assistant proposes it and writes it once the user agrees. */
    reviewFlow: (flow: MockupFlow, index: number): void => {
      plan(
        t("dms.mockup.flows.review_prompt", {
          name: mockupReference(t, handoff.mockup()),
          title: flow.title,
          pointer: `/flows/${index}`,
          steps: brokenSteps(t, flow),
        }),
      );
    },
    resolveComments: (): void => {
      const page = options.isOverview.value
        ? undefined
        : options.currentPage.value?.id;
      handoff.request({
        source: "resolve-comments",
        ...(page !== undefined && { page }),
      });
    },
  };
}
