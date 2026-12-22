import { ref, shallowRef, type Ref } from "vue";
import type {
  MockupAssistantPromptBlock,
  MockupAssistantPromptTarget,
} from "../../../utils/mockupAssistant";
import { dispatchMockupAssistantPrompt } from "../../utils/mockupHandoff";

/** What the editor hands the AI: a request about a custom zone, a build, or the open comments to resolve. */
export type MockupHandoffRequest =
  | {
      source: "custom-zone";
      prompt: string;
      block: MockupAssistantPromptBlock;
    }
  | {
      source: "build";
      target?: MockupAssistantPromptTarget;
      /** For a build started in the Studio, the titles of its pages neither built nor failed. */
      started?: readonly string[];
    }
  | { source: "resolve-comments"; page?: string };

/** The full command the developer copies for a request that names the mockup alone. */
export type MockupCommand = Extract<
  MockupHandoffRequest,
  { source: "build" | "resolve-comments" }
>;

/** The mockup a request names: its folder name, and its title when that differs. */
export interface HandoffMockup {
  name: string;
  title?: string;
}

/** What the copy modal shows: the prompt the developer copies, and a line on what to add to it in their own AI tool. */
export interface MockupFallback {
  prompt: string;
  note?: string;
}

/** The request the developer copies when no assistant claimed it. */
export interface MockupHandoff {
  /** What the copy modal shows; undefined while it is closed. */
  fallback: Ref<MockupFallback | undefined>;
  /** Whether the last request went unclaimed: no assistant listens here. */
  isUnclaimed: Ref<boolean>;
  request: (request: MockupHandoffRequest) => void;
  /** The mockup a request names now: its folder name, and its title when that differs. */
  mockup: () => HandoffMockup;
  /** The full command for a request that names the mockup alone, as the developer copies it. */
  commandOf: (request: MockupCommand) => string;
}

/**
 * Hands requests to the DMS assistant: each one is dispatched as a
 * `dms:assistant-prompt` event, and when nobody claims it, the copy modal
 * opens with what the developer would type into their own AI tool, except for
 * a build, whose prompt the build page shows. A build, and a request to
 * resolve the open comments, hand the assistant the mockup's name, and its
 * title when that differs, which the chat writes its request from; their copy
 * is the full command.
 */
export function useMockupHandoff(options: {
  mockup: string;
  /** The mockup's title as the viewer shows it now. */
  title: () => string;
  command: (mockup: HandoffMockup, request: MockupCommand) => string;
}): MockupHandoff {
  const fallback = shallowRef<MockupFallback>();
  const isUnclaimed = ref(false);

  function named(): HandoffMockup {
    const title = options.title();
    return title === options.mockup
      ? { name: options.mockup }
      : { name: options.mockup, title };
  }

  function claimed(next: MockupHandoffRequest, mockup: HandoffMockup): boolean {
    const asked = {
      prompt: mockup.name,
      ...(mockup.title !== undefined && { title: mockup.title }),
    };
    switch (next.source) {
      case "build":
        return dispatchMockupAssistantPrompt({
          ...asked,
          source: "build",
          ...(next.target && { target: next.target }),
        });
      case "resolve-comments":
        return dispatchMockupAssistantPrompt({
          ...asked,
          source: "resolve-comments",
          ...(next.page !== undefined && { page: next.page }),
        });
      default:
        return dispatchMockupAssistantPrompt({
          prompt: next.prompt,
          block: next.block,
          source: next.source,
        });
    }
  }

  function request(next: MockupHandoffRequest): void {
    const mockup = named();
    isUnclaimed.value = !claimed(next, mockup);
    if (!isUnclaimed.value || next.source === "build") return;
    fallback.value = {
      prompt:
        next.source === "resolve-comments"
          ? options.command(mockup, next)
          : next.prompt,
    };
  }

  return {
    fallback,
    isUnclaimed,
    request,
    mockup: named,
    commandOf: (next) => options.command(named(), next),
  };
}
