// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import {
  built,
  click,
  en,
  mountCards,
  text,
} from "./helpers/mockup-cards-runtime";

const LINK = "[data-dms-mockup-own-agent-link]";
const panel = (root: HTMLElement) =>
  root.querySelector("[data-dms-mockup-own-agent-panel]");
const prompt = (root: HTMLElement, kind: string) =>
  text(
    root,
    `[data-dms-mockup-own-agent-prompt="${kind}"] [data-dms-mockup-own-agent-text]`,
  );

let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

it("says under the New mockup card that mockups can be worked with one's own agent, and opens the panel from there (fails on a line outside the card, or a link that opens nothing)", async () => {
  const root = await mountCards([built]);

  const card = root.querySelector("[data-dms-mockup-cards] > li");
  expect(card?.querySelector("[data-dms-mockup-new]")).not.toBeNull();
  expect(text(card ?? root, "[data-dms-mockup-own-agent-line]")).toBe(
    `${en.dms.mockup.agent_page_hint} ${en.dms.mockup.agent_page_link}`,
  );
  expect(panel(root)).toBeNull();

  await click(card?.querySelector(LINK) ?? root);

  expect(panel(root)).not.toBeNull();
  expect(root.querySelector("[data-modal]")?.getAttribute("data-modal")).toBe(
    en.dms.mockup.agent_title,
  );
});

it("says it under the New mockup button of an empty project too (fails on a project with no mockup left without the way to work with one's own agent)", async () => {
  const root = await mountCards([]);

  expect(root.querySelector("[data-dms-mockup-own-agent-line]")).not.toBeNull();
  await click(root.querySelector(LINK) ?? root);

  expect(panel(root)).not.toBeNull();
});

it("opens the general prompts, with a placeholder in place of a mockup's name, and the install commands (fails on a prompt that names a mockup of the list, or a placeholder that is not written <name>)", async () => {
  const root = await mountCards([built]);

  await click(root.querySelector(LINK) ?? root);

  expect(prompt(root, "modify")).toBe(
    '/dms-mockup Modify the mockup "<name>": <what you want>',
  );
  expect(prompt(root, "build")).toBe(
    '/dms-mockup-build Build the mockup "<name>"',
  );
  expect(prompt(root, "create")).toBe(
    "/dms-mockup Create a mockup: <what you want>. Settle every open decision with me through the dms-grill skill first, and write the spec only once I said yes.",
  );
  expect(panel(root)?.textContent).not.toContain(built.name);
  expect(
    root.querySelector('[data-dms-mockup-own-agent-install="claude"]'),
  ).not.toBeNull();
  expect(
    root.querySelector('[data-dms-mockup-own-agent-install="codex"]'),
  ).not.toBeNull();
});

it("copies a general prompt exactly as shown, and closes (fails on a copy that adds a mockup's name, or a Close that leaves the dialog open)", async () => {
  const root = await mountCards([built]);
  await click(root.querySelector(LINK) ?? root);

  await click(
    root.querySelector(
      '[data-dms-mockup-own-agent-prompt="modify"] [data-dms-mockup-own-agent-copy]',
    ) ?? root,
  );

  expect(writeText).toHaveBeenCalledExactlyOnceWith(
    '/dms-mockup Modify the mockup "<name>": <what you want>',
  );
  const close = [...root.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === en.dms.mockup.close,
  );
  await click(close ?? root);
  expect(panel(root)).toBeNull();
});
