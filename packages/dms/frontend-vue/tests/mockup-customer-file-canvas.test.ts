// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { flush } from "./helpers/mockup-runtime";
import { overviewPages } from "./helpers/mockup-overview";

const ADDRESS = "studio@example.com";

/** Four pages, p2 with a state, and one flow over p1 and p4. */
const shop = (): Partial<MockupState> => ({
  pages: overviewPages(4).map((page, index) => ({
    ...page,
    ...(index === 1 && {
      states: [{ name: "refused", title: "Card refused", tree: [], paths: {} }],
    }),
  })),
  flows: [
    {
      id: "sell",
      role: "Seller",
      chapter: "Selling",
      title: "Sell",
      description: "",
      steps: [
        { page: "p1", text: "Scan the items" },
        { page: "p4", text: "Take the payment" },
      ],
    },
  ],
});

let studio: CustomerStudio;
let file: CustomerFileWindow;

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Presses `letter` on `target`, the page by default. */
async function key(letter: string, target?: Element) {
  (target ?? file.window.document.body).dispatchEvent(
    new file.window.window.KeyboardEvent("keydown", {
      key: letter,
      code: `Key${letter.toUpperCase()}`,
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
}

/** Clicks what `selector` finds at a point of the screen with the mouse, where every box of the file spans 1200 by 800 pixels, not the proportions of a page 1280 by 900. */
async function clickAt(selector: string, x: number, y: number) {
  defined(file.find(selector)).dispatchEvent(
    new file.window.window.MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      detail: 1,
    }),
  );
  await flush();
}

const pressed = () =>
  file
    .findAll(".cf-stage:not([hidden]) .cf-tools [aria-pressed='true']")
    .map((entry) => entry.getAttribute("aria-label"));

const pinsIn = (selector: string) =>
  file
    .findAll(`${selector} .cf-pin`)
    .map((pin) => `${pin.style.left} ${pin.style.top}`);

const isPageOpen = () => file.find("[data-sheet]") !== null;

const hint = () => file.find(".cf-hint")?.textContent;

describe("the canvases of a customer's file", () => {
  it("place a comment with the Comment tool where a flow step, a page of All pages or a state in its tray is clicked, without opening it, while the bar says a click places a comment, the same comment the open page pins and the mail brings back, while a click with the Hand, a key typed in a comment and a key pressed in the send dialog change nothing (fails when the bar says a click opens a page while the tool is on, when a comment lands on another page, state or point, shows twice, opens its page, or when the Hand, a typed letter or a key pressed in the send dialog acts)", async () => {
    const capture = {
      key: "k",
      src: "data:image/webp;base64,AAAA",
      height: 900,
      blocks: [],
    };
    studio = await mountCustomerStudio({
      state: shop(),
      captures: { stored: { p1: capture, p2: capture, p4: capture } },
    });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    await key("c");
    const armedHint = hint();
    await clickAt('.cf-step[data-page="p1"]', 600, 320);
    const stepOpened = isPageOpen();
    const placedHint = hint();
    await file.write("Say who sells");
    await key("h", defined(file.find("textarea[data-comment]")));
    const toolWhileTyping = pressed();
    const onFlow = pinsIn(".cf-stage:not([hidden])");

    await file.press("All pages");
    const onDiagram = pinsIn(".cf-stage:not([hidden])");
    await file.press("Click the page to pin a comment. Escape cancels.");
    await clickAt('.cf-frame[data-page="p4"]', 300, 128);
    await file.write("Keep the cash apart");
    const onFrame = pinsIn(".cf-stage:not([hidden])");
    await file.click('[data-states="p2"]');
    await key("c");
    await clickAt('.cf-state-page[data-page="p2~refused"]', 900, 640);
    const stateOpened = isPageOpen();
    await file.write("Say why");
    await key("c");
    await clickAt('[data-state="p2~refused"] .cf-pin', 900, 640);
    const markOpened = isPageOpen();
    await file.write("And the reason");
    const onState = pinsIn('[data-state="p2~refused"]');

    await key("h");
    const handTool = pressed();
    await clickAt('.cf-frame[data-page="p1"]', 600, 400);
    const handOpened = isPageOpen();
    const count = file.comments().length;

    await key("v");
    await file.open("p4");
    const onPage = pinsIn("[data-sheet]");
    await file.press("Back to all pages");
    await file.press("Send by email");
    await key("h", defined(file.find("dialog")));
    const toolUnderDialog = pressed();
    await studio.paste(defined(file.mail()));
    const back = await studio.runImport();

    expect([stepOpened, stateOpened, markOpened, handOpened]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect([armedHint, placedHint]).toEqual([
      "Click the page where you want to comment.",
      "Click a page to open it and comment on it.",
    ]);
    expect([toolWhileTyping, toolUnderDialog]).toEqual([
      ["Select"],
      ["Select"],
    ]);
    expect(onFlow).toHaveLength(1);
    expect(onDiagram).toEqual(onFlow);
    expect(onFrame).toHaveLength(2);
    expect(onState).toHaveLength(2);
    expect(handTool).toEqual(["Hand"]);
    expect(count).toBe(4);
    expect(onPage).toEqual(onFrame.filter((pin) => !onFlow.includes(pin)));
    expect(back).toEqual({
      comments: [
        expect.objectContaining({
          page: "p1",
          text: "Say who sells",
          offset: { x: 0.5, y: 0.4 },
        }),
        expect.objectContaining({
          page: "p4",
          text: "Keep the cash apart",
          offset: { x: 0.25, y: 0.16 },
        }),
        expect.objectContaining({
          page: "p2",
          state: "refused",
          text: "Say why",
          offset: { x: 0.75, y: 0.8 },
        }),
        expect.objectContaining({
          page: "p2",
          state: "refused",
          text: "And the reason",
          offset: { x: 0.75, y: 0.8 },
        }),
      ],
    });
  });
});
