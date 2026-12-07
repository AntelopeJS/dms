import { computed, type Ref } from "vue";
import { ownAgentPrompts } from "../../mockups/ownAgent";
import { useAssistantActions } from "./useAssistantActions";
import { useCopyFeedback } from "../clipboard/useCopyFeedback";
import { useMockupOwnAgent } from "./useMockupOwnAgent";
import type { MockupHandoff } from "./useMockupHandoff";

interface AgentPanelOptions {
  handoff: Pick<MockupHandoff, "mockup">;
  /** The full command for a coding agent to build the mockup, or resolve its open comments. */
  commandOf: (source: "build" | "resolve-comments") => string;
  /** The page on screen, undefined while the Overview shows every page. */
  viewedPage: Readonly<Ref<{ title: string } | undefined>>;
  isOverview: Readonly<Ref<boolean>>;
}

/**
 * The viewer's own-agent panel: whether it is open, the prompts it lists for
 * this mockup and the page on screen, and the copy the arrow menus of
 * "Build it" and "Resolve with AI" run with the same command.
 */
export function useMockupAgentPanel(options: AgentPanelOptions) {
  const { t } = useI18n();
  const toast = useToast();
  const { copyText } = useCopyFeedback();
  const assistant = useAssistantActions();
  const ownAgent = useMockupOwnAgent({
    hasAssistant: computed(() => assistant.value !== null),
  });
  const prompts = computed(() => {
    const page = options.isOverview.value
      ? undefined
      : options.viewedPage.value;
    return ownAgentPrompts(t, {
      mockup: options.handoff.mockup(),
      build: options.commandOf("build"),
      resolve: options.commandOf("resolve-comments"),
      ...(page && { page: { title: page.title } }),
    });
  });

  async function copyPrompt(
    source: "build" | "resolve-comments",
  ): Promise<void> {
    await copyText(options.commandOf(source), true);
    toast.add({ color: "success", title: t("dms.mockup.agent_copied") });
  }

  return { agent: ownAgent, prompts, copy: copyPrompt };
}
