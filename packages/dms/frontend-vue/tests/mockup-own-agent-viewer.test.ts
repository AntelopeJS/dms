// @vitest-environment jsdom
import { ULink } from "./helpers/mockup-ui-stand-ins";
import { reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OWN_AGENT_DISMISSED_KEY } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupOwnAgent";
import {
  annotation,
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
  type ViewerOptions,
} from "./helpers/mockup-runtime";

const PANEL = "[data-dms-mockup-own-agent]";
const TOGGLE = "[data-dms-mockup-own-agent-toggle]";
const COPY_MENU_ITEM = '[data-menu-item="dms.mockup.agent_copy_prompt"]';

let viewer: MountedViewer;
let runtime: MockupRuntime;
let writeText: ReturnType<typeof vi.fn>;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const click = async (selector: string) => {
  find(selector)?.click();
  await flush();
};
const promptText = (kind: string) =>
  find(
    `[data-dms-mockup-own-agent-prompt="${kind}"] [data-dms-mockup-own-agent-text]`,
  )?.textContent?.trim();

async function open(
  options: ViewerOptions = {},
  query?: Record<string, string>,
  isDismissed = false,
): Promise<void> {
  runtime = stubMockupRuntime(query ? { query } : {});
  if (isDismissed) sessionStorage.setItem(OWN_AGENT_DISMISSED_KEY, "true");
  viewer = await mountViewer({ ULink }, options);
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await flush();
}

beforeEach(() => {
  sessionStorage.clear();
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the top bar button", () => {
  it("is there with an assistant and without one, before Build it (fails on a button only shown when no assistant runs, or one drawn after Build it)", async () => {
    for (const assistant of [
      undefined,
      { isAvailable: true, startConversation: vi.fn() },
    ]) {
      await open({ assistant });

      const toggle = find(TOGGLE);
      const build = find("[data-dms-mockup-build]");
      if (!toggle || !build) throw new TypeError("no top bar button");
      expect(
        toggle.compareDocumentPosition(build) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      viewer.unmount();
      vi.unstubAllGlobals();
    }
    await open();
  });

  it("opens and hides the panel when an assistant runs, and says which (fails on a button that does nothing, or one that does not report its state)", async () => {
    await open({ assistant: { isAvailable: true } });
    expect(find(PANEL)).toBeNull();
    expect(find(TOGGLE)?.getAttribute("aria-pressed")).toBe("false");

    await click(TOGGLE);
    expect(find(PANEL)).not.toBeNull();
    expect(find(TOGGLE)?.getAttribute("aria-pressed")).toBe("true");

    await click(TOGGLE);
    expect(find(PANEL)).toBeNull();
  });
});

describe("the panel", () => {
  it("is open by default without an assistant, and not with one (fails on a panel that waits to be asked when there is no assistant, or one that crowds a viewer that has its own)", async () => {
    await open();
    expect(find(PANEL)).not.toBeNull();
    viewer.unmount();
    vi.unstubAllGlobals();

    await open({ assistant: { isAvailable: true } });
    expect(find(PANEL)).toBeNull();
  });

  it("remembers, for the browser session, that it was hidden (fails on a hide that is not stored, so the panel comes back on the next mockup or after a reload)", async () => {
    await open();

    await click("[data-dms-mockup-own-agent-dismiss]");

    expect(find(PANEL)).toBeNull();
    expect(sessionStorage.getItem(OWN_AGENT_DISMISSED_KEY)).toBe("true");
  });

  it("does not open by default once it was hidden in the session, and still opens when asked (fails on a default that ignores the hide, or a button that cannot bring it back)", async () => {
    await open({}, undefined, true);

    expect(find(PANEL)).toBeNull();
    await click(TOGGLE);
    expect(find(PANEL)).not.toBeNull();
  });

  it("closes a panel that only opened by default when an assistant starts, and keeps one the developer opened (fails on an assistant that starts beside a panel it makes useless, or a panel taken from the developer who asked for it)", async () => {
    const assistant = reactive({ isAvailable: false });
    await open({ assistant });
    expect(find(PANEL)).not.toBeNull();

    assistant.isAvailable = true;
    await flush();
    expect(find(PANEL)).toBeNull();

    assistant.isAvailable = false;
    await click(TOGGLE);
    expect(find(PANEL)).not.toBeNull();
    assistant.isAvailable = true;
    await flush();
    expect(find(PANEL)).not.toBeNull();
  });

  it("lists the install commands of Claude Code and Codex, each copyable, and the install guide (fails on a command that is not copied exactly as shown, or a missing agent)", async () => {
    await open();

    expect(
      find('[data-dms-mockup-own-agent-install="claude"]')?.textContent,
    ).toContain(
      "claude plugin marketplace add AntelopeJS/agent-skills\nclaude plugin install antelopejs@antelopejs",
    );
    expect(
      find('[data-dms-mockup-own-agent-install="codex"]')?.textContent,
    ).toContain(
      "codex plugin marketplace add AntelopeJS/agent-skills\ncodex plugin add antelopejs@antelopejs",
    );
    expect(find("[data-dms-mockup-own-agent-docs]")?.getAttribute("href")).toBe(
      "https://dms.antelopejs.com/docs/ai-and-claude-code/coding-agent/install",
    );

    find(
      '[data-dms-mockup-own-agent-install="codex"] [data-dms-mockup-own-agent-copy]',
    )?.click();
    await flush();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      "codex plugin marketplace add AntelopeJS/agent-skills\ncodex plugin add antelopejs@antelopejs",
    );
  });

  it("lists a prompt to copy for this mockup: modify, build, resolve, and resolve this page (fails on a prompt that names no mockup, or a page prompt the Overview offers)", async () => {
    await open();

    expect(promptText("modify")).toBe(
      "/antelopejs:dms-mockup dms.mockup.prompt_modify dms.mockup.prompt_mockup demo,<dms.mockup.agent_change>",
    );
    expect(promptText("build")).toBe(
      "/antelopejs:dms-mockup-build dms.mockup.prompt_build dms.mockup.prompt_mockup demo",
    );
    expect(promptText("resolve")).toContain(
      "dms.mockup.prompt_resolve_comments",
    );
    expect(promptText("resolve-page")).toContain(
      "dms.mockup.prompt_resolve_comments_page",
    );
    viewer.unmount();
    vi.unstubAllGlobals();

    await open({}, { name: "demo" });
    expect(find('[data-dms-mockup-own-agent-prompt="build"]')).not.toBeNull();
    expect(
      find('[data-dms-mockup-own-agent-prompt="resolve-page"]'),
    ).toBeNull();
  });

  it("copies the prompt it shows, and says it asks to run the agent in the project's folder (fails on a copy of another text, or the missing instruction)", async () => {
    await open();

    find(
      '[data-dms-mockup-own-agent-prompt="build"] [data-dms-mockup-own-agent-copy]',
    )?.click();
    await flush();

    expect(writeText).toHaveBeenCalledExactlyOnceWith(promptText("build"));
    expect(find("[data-dms-mockup-own-agent-run-in]")?.textContent).toContain(
      "dms.mockup.agent_run_in",
    );
  });
});

describe("the arrow menus", () => {
  const events: Event[] = [];
  const listen = (event: Event) => events.push(event);

  beforeEach(() => {
    events.length = 0;
    window.addEventListener("dms:assistant-prompt", listen);
  });
  afterEach(() => window.removeEventListener("dms:assistant-prompt", listen));

  it("copies, from Build it, the prompt the panel shows for building, and asks no assistant (fails on a menu that copies another text, or one that hands the assistant a build)", async () => {
    await open({ assistant: { isAvailable: true } });
    await click(TOGGLE);

    await click(`[data-dms-mockup-topbar] ${COPY_MENU_ITEM}`);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(promptText("build"));
    expect(runtime.toasts).toContainEqual({
      color: "success",
      title: "dms.mockup.agent_copied",
    });
    expect(events).toEqual([]);
  });

  it("copies, from Resolve with AI, the prompt the panel shows for resolving, and asks no assistant (fails on a menu that copies the build prompt, or one that dispatches a resolve)", async () => {
    await open({ assistant: { isAvailable: true } });
    await viewer.publish("annotations", {
      annotations: [annotation({ id: "a1" })],
    });
    await click(TOGGLE);

    await click(`[data-dms-mockup-resolve-bar] ${COPY_MENU_ITEM}`);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(promptText("resolve"));
    expect(writeText.mock.calls[0]?.[0]).toContain(
      "dms.mockup.prompt_resolve_comments",
    );
    expect(events).toEqual([]);
  });
});
