// @vitest-environment jsdom
import { ULink } from "./helpers/mockup-ui-stand-ins";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMockupOwnAgentDraft } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupOwnAgentDraft";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const PANEL = '[role="dialog"] [data-dms-mockup-own-agent-panel]';
const PROMPT = "/dms-mockup Draw it\n- mockups/demo/references/sketch.png";

let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function open(offered?: { name: string; prompt: string }) {
  stubMockupRuntime();
  if (offered) useMockupOwnAgentDraft().offer(offered.name, offered.prompt);
  viewer = await mountViewer({ ULink });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await flush();
}

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

it("opens with the own-agent panel already open, the draft prompt listed first and the others after it (fails on a panel that waits for a click, a draft listed last, or a draft that is lost on the way)", async () => {
  await open({ name: "demo", prompt: PROMPT });

  expect(find(PANEL)).not.toBeNull();
  const kinds = [
    ...viewer.host.querySelectorAll("[data-dms-mockup-own-agent-prompt]"),
  ].map((item) => item.getAttribute("data-dms-mockup-own-agent-prompt"));
  expect(kinds[0]).toBe("draft");
  expect(kinds).toContain("build");
  expect(
    find(
      '[data-dms-mockup-own-agent-prompt="draft"] [data-dms-mockup-own-agent-text]',
    )?.textContent,
  ).toBe(PROMPT);
  expect(find('[data-dms-mockup-own-agent-install="claude"]')).not.toBeNull();
});

it("opens closed, with no draft prompt, when the request was held for another mockup, and leaves it for that one (fails on a draft shown on the wrong mockup, or one taken from its owner)", async () => {
  await open({ name: "other", prompt: PROMPT });

  expect(find(PANEL)).toBeNull();
  expect(useMockupOwnAgentDraft().take("other")).toBe(PROMPT);
});

it("opens closed on a mockup nothing was offered for (fails on a panel forced open on every viewer)", async () => {
  await open();

  expect(find(PANEL)).toBeNull();
});

it("hands the draft over once: asking again for the same mockup finds nothing (fails on a draft that reopens the panel on every visit)", async () => {
  await open({ name: "demo", prompt: PROMPT });

  expect(useMockupOwnAgentDraft().take("demo")).toBeUndefined();
});
