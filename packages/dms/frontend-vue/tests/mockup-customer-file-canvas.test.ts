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

describe("the canvases of a customer's file", () => {
  it("place a comment with the Comment tool where a flow step, a page of All pages or a state in its tray is clicked, without opening it, the same comment the open page pins and the mail brings back, while a click with the Hand and a key typed in a comment change nothing (fails when a comment lands on another page, state or point, shows twice, opens its page, or when the Hand or a typed letter acts)", async () => {
    const capture = {
      key: "k",
      src: "data:image/webp;base64,AAAA",
      height: 1000,
      blocks: [],
    };
    studio = await mountCustomerStudio({
      state: shop(),
      captures: { stored: { p1: capture, p2: capture, p4: capture } },
    });
    file = await openCustomerFile(defined(await studio.exportTo(ADDRESS)));
    const { KeyboardEvent: FileKeyboardEvent, MouseEvent: FileMouseEvent } =
      file.window.window;
    const key = async (letter: string, target?: Element) => {
      (target ?? file.window.document.body).dispatchEvent(
        new FileKeyboardEvent("keydown", {
          key: letter,
          code: `Key${letter.toUpperCase()}`,
          bubbles: true,
          cancelable: true,
        }),
      );
      await flush();
    };
    const clickAt = async (selector: string, x: number, y: number) => {
      defined(file.find(selector)).dispatchEvent(
        new FileMouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
        }),
      );
      await flush();
    };
    const pressed = () =>
      file
        .findAll(".cf-stage:not([hidden]) .cf-tools [aria-pressed='true']")
        .map((entry) => entry.getAttribute("aria-label"));
    const pinsIn = (selector: string) =>
      file
        .findAll(`${selector} .cf-pin`)
        .map((pin) => `${pin.style.left} ${pin.style.top}`);
    const isPageOpen = () => file.find("[data-sheet]") !== null;

    await key("c");
    await clickAt('.cf-step[data-page="p1"]', 600, 375);
    const stepOpened = isPageOpen();
    await file.write("Say who sells");
    await key("h", defined(file.find("textarea[data-comment]")));
    const toolWhileTyping = pressed();
    const onFlow = pinsIn(".cf-stage:not([hidden])");

    await file.press("All pages");
    const onDiagram = pinsIn(".cf-stage:not([hidden])");
    await file.press("Click the page to pin a comment. Escape cancels.");
    await clickAt('.cf-frame[data-page="p4"]', 300, 150);
    await file.write("Keep the cash apart");
    const onFrame = pinsIn(".cf-stage:not([hidden])");
    await file.click('[data-states="p2"]');
    await key("c");
    await clickAt('.cf-state-page[data-page="p2~refused"]', 900, 750);
    const stateOpened = isPageOpen();
    await file.write("Say why");
    const onState = pinsIn('[data-state="p2~refused"]');

    await key("h");
    const handTool = pressed();
    await clickAt('.cf-frame[data-page="p1"]', 600, 400);
    const handOpened = isPageOpen();
    const count = file.comments().length;

    await key("v");
    await file.open("p4");
    const onPage = pinsIn("[data-sheet]");
    await file.press("Send by email");
    await studio.paste(defined(file.mail()));
    const back = await studio.runImport();

    expect([stepOpened, stateOpened, handOpened]).toEqual([
      false,
      false,
      false,
    ]);
    expect(toolWhileTyping).toEqual(["Select"]);
    expect(onFlow).toHaveLength(1);
    expect(onDiagram).toEqual(onFlow);
    expect(onFrame).toHaveLength(2);
    expect(onState).toHaveLength(1);
    expect(handTool).toEqual(["Hand"]);
    expect(count).toBe(3);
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
      ],
    });
  });
});
