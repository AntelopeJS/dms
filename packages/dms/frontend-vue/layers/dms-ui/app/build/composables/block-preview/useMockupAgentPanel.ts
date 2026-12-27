import { computed, type Ref } from "vue";
import { ownAgentPrompts } from "../../mockups/ownAgent";
import { useCopyFeedback } from "../clipboard/useCopyFeedback";
import type { MockupHandoff } from "./useMockupHandoff";

interface AgentPanelOptions {
  handoff: Pick<MockupHandoff, "mockup">;
  /** The full command for a coding agent to build the mockup, or resolve its open comments. */
  commandOf: (source: "build" | "resolve-comments") => string;
  /** The page on screen, undefined while the Overview shows every page. */
  viewedPage: Readonly<Ref<{ title: string } | undefined>>;
  isOverview: Readonly<Ref<boolean>>;
  /** The request that draws the mockup, listed first, when it was just created without the assistant. */
  draft?: string;
}

/**
 * The viewer's own-agent prompts for this mockup and the page on screen,
 * which its modal lists, and the copy the arrow menus of
 * "Build it" and "Resolve with AI" run with the same command.
 */
export function useMockupAgentPanel(options: AgentPanelOptions) {
  const { t } = useI18n();
  const toast = useToast();
  const presenter = useApiErrorPresenter();
  const { copyText } = useCopyFeedback();
  const prompts = computed(() => {
    const page = options.isOverview.value
      ? undefined
      : options.viewedPage.value;
    return ownAgentPrompts(t, {
      mockup: options.handoff.mockup(),
      build: options.commandOf("build"),
      resolve: options.commandOf("resolve-comments"),
      ...(page && { page: { title: page.title } }),
      ...(options.draft !== undefined && { draft: options.draft }),
    });
  });

  async function copyPrompt(
    source: "build" | "resolve-comments",
  ): Promise<void> {
    try {
      await copyText(options.commandOf(source), true);
    } catch (error) {
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.agent_copy_failed",
      });
      return;
    }
    toast.add({ color: "success", title: t("dms.mockup.agent_copied") });
  }

  return { prompts, copy: copyPrompt };
}
