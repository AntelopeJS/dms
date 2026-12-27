// @vitest-environment jsdom
import { ULink } from "./helpers/mockup-ui-stand-ins";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENU_ITEM, menuItem } from "./helpers/mockup-menu";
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

const MODAL = '[role="dialog"]';
const PANEL = `${MODAL} [data-dms-mockup-own-agent-panel]`;
const ITEM = "[data-dms-mockup-own-agent-open]";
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
): Promise<void> {
  runtime = stubMockupRuntime(query ? { query } : {});
  viewer = await mountViewer({ ULink }, options);
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await flush();
}

beforeEach(() => {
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

describe("the menu entry", () => {
  it("opens the modal on the entry, with an assistant and without one, and closes it again (fails on an entry that only exists when no assistant runs, or one that opens nothing)", async () => {
    for (const assistant of [
      undefined,
      { isAvailable: true, startConversation: vi.fn() },
    ]) {
      await open({ assistant });
      expect(find(MODAL)).toBeNull();

      await click(ITEM);
      expect(find(PANEL)).not.toBeNull();

      [...viewer.host.querySelectorAll<HTMLElement>(`${MODAL} button`)]
        .at(-1)
        ?.click();
      await flush();
      expect(find(MODAL)).toBeNull();
      viewer.unmount();
      vi.unstubAllGlobals();
    }
    await open();
  });

  it("sits in the menu's second group, after the exports and before the shortcuts, and no button of the bar opens it (fails when the entry moves, or a bar button comes back)", async () => {
    await open();

    const labels = [...viewer.host.querySelectorAll("[data-menu-item]")].map(
      (item) => item.getAttribute("data-menu-item"),
    );
    expect(labels.indexOf(MENU_ITEM.ownAgent)).toBe(
      labels.indexOf(MENU_ITEM.customerImport) + 1,
    );
    expect(labels.indexOf(MENU_ITEM.ownAgent)).toBe(
      labels.indexOf(MENU_ITEM.shortcuts) - 1,
    );
    expect(
      find("[data-dms-mockup-topbar] [data-dms-mockup-own-agent-toggle]"),
    ).toBeNull();
    expect(menuItem(viewer.host, MENU_ITEM.ownAgent)).not.toBeNull();
  });
});

describe("the modal", () => {
  it("opens by itself on no mockup, with or without an assistant, and the page holds no strip (fails on a panel that opens by default without an assistant, or a strip under the top bar)", async () => {
    for (const assistant of [undefined, { isAvailable: true }]) {
      await open({ assistant });

      expect(find(MODAL)).toBeNull();
      expect(find(PANEL)).toBeNull();
      expect(find("[data-dms-mockup-own-agent]")).toBeNull();
      expect(find("[data-dms-mockup-own-agent-dismiss]")).toBeNull();
      viewer.unmount();
      vi.unstubAllGlobals();
    }
    await open();
  });

  it("lists the install commands of Claude Code and Codex, each copyable, and the install guide (fails on a command that is not copied exactly as shown, or a missing agent)", async () => {
    await open();
    await click(ITEM);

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
      "https://dms.antelopejs.com/docs/ai-and-claude-code/install",
    );

    find(
      '[data-dms-mockup-own-agent-install="codex"] [data-dms-mockup-own-agent-copy]',
    )?.click();
    await flush();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      "codex plugin marketplace add AntelopeJS/agent-skills\ncodex plugin add antelopejs@antelopejs",
    );
  });

  it("lists the prompts of this mockup to copy, not the general ones: modify, build, resolve, and resolve this page (fails on a prompt that names no mockup, a general create prompt, or a page prompt the Overview offers)", async () => {
    await open();
    await click(ITEM);

    expect(promptText("modify")).toBe(
      "/dms-mockup dms.mockup.prompt_modify dms.mockup.prompt_mockup demo,<dms.mockup.agent_change>",
    );
    expect(promptText("build")).toBe(
      "/dms-mockup-build dms.mockup.prompt_build dms.mockup.prompt_mockup demo",
    );
    expect(promptText("resolve")).toContain(
      "dms.mockup.prompt_resolve_comments",
    );
    expect(promptText("resolve-page")).toContain(
      "dms.mockup.prompt_resolve_comments_page",
    );
    expect(find('[data-dms-mockup-own-agent-prompt="create"]')).toBeNull();
    expect(find(PANEL)?.textContent).not.toContain(
      "dms.mockup.agent_prompts_general",
    );
    viewer.unmount();
    vi.unstubAllGlobals();

    await open({}, {});
    await click(ITEM);
    expect(find('[data-dms-mockup-own-agent-prompt="build"]')).not.toBeNull();
    expect(
      find('[data-dms-mockup-own-agent-prompt="resolve-page"]'),
    ).toBeNull();
  });

  it("copies the prompt it shows, and says it asks to run the agent in the project's folder (fails on a copy of another text, or the missing instruction)", async () => {
    await open();
    await click(ITEM);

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
    await click(ITEM);

    await click(`[data-dms-mockup-topbar] ${COPY_MENU_ITEM}`);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(promptText("build"));
    expect(runtime.toasts).toContainEqual({
      color: "success",
      title: "dms.mockup.agent_copied",
    });
    expect(events).toEqual([]);
  });

  it("says the prompt was not copied when the browser refuses the clipboard (fails when the refusal goes unsaid, or reads as a copy)", async () => {
    writeText.mockRejectedValue(new Error("NotAllowedError"));
    await open({ assistant: { isAvailable: true } });

    await click(`[data-dms-mockup-topbar] ${COPY_MENU_ITEM}`);

    expect(runtime.toasts).toEqual([
      { color: "error", fallbackKey: "dms.mockup.agent_copy_failed" },
    ]);
  });

  it("copies, from Resolve with AI, the prompt the panel shows for resolving, and asks no assistant (fails on a menu that copies the build prompt, or one that dispatches a resolve)", async () => {
    await open({ assistant: { isAvailable: true } });
    await viewer.publish("annotations", {
      annotations: [annotation({ id: "a1" })],
    });
    await click(ITEM);

    await click(`[data-dms-mockup-resolve-bar] ${COPY_MENU_ITEM}`);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(promptText("resolve"));
    expect(writeText.mock.calls[0]?.[0]).toContain(
      "dms.mockup.prompt_resolve_comments",
    );
    expect(events).toEqual([]);
  });
});
