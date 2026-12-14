import type { Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import { mockupCommand } from "../../mockups/ownAgent";
import { pagesToBuild } from "../../utils/mockupFrame";
import { blockName, nodeLabel } from "../../utils/mockupOutline";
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

/**
 * What the viewer asks of the DMS assistant: build the mockup, or the live
 * page a converted page names, resolve the open comments of the page on
 * screen or of every page, and write a block's custom zone. Each is a
 * request to the handoff, and the runs follow the assistant's answers. The
 * build of a mockup of an existing app names the pages it builds.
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
      block: blockName(node, options.catalog.byType.value),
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
    /** Asks the assistant to build the mockup, or the live page a converted page names unless the mockup builds several pages. */
    build: (): void => {
      handoff.request(buildRequest());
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
