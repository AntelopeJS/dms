// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { crmPages, CRM_CATEGORIES } from "./helpers/crm-mockup";
import {
  type CustomerFileWindow,
  type CustomerStudio,
  mountCustomerStudio,
  openCustomerFile,
} from "./helpers/customer-file";
import { defined } from "./helpers/defined";
import { flush } from "./helpers/mockup-runtime";

let studio: CustomerStudio;
let file: CustomerFileWindow;

beforeEach(async () => {
  studio = await mountCustomerStudio({
    state: { pages: crmPages(), categories: CRM_CATEGORIES },
  });
  file = await openCustomerFile(
    defined(await studio.exportTo("studio@example.com")),
  );
});

afterEach(() => {
  studio.viewer.unmount();
  document.body.replaceChildren();
  clearMockupCaptures("demo");
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("leaves the diagram where it is when the mouse comes back after a press released outside it (fails when it follows a mouse with no button held)", async () => {
  const diagram = defined(file.find(".cf-diagram"));
  const world = defined(file.find(".cf-world"));
  const { PointerEvent: FilePointerEvent } = file.window.window;
  const point = (type: string, x: number, y: number, buttons: number) =>
    diagram.dispatchEvent(
      new FilePointerEvent(type, {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        clientX: x,
        clientY: y,
        buttons,
      }),
    );
  diagram.setPointerCapture = () => undefined;
  const before = world.style.transform;

  point("pointerdown", 300, 2, 1);
  point("pointermove", 500, 300, 0);
  await flush();

  expect(world.style.transform).toBe(before);
});

it("adds a comment in the place of the last one when that one was left empty (fails when pressing the button drops the empty comment, which moves the button from under the press)", async () => {
  await file.open("leads");
  await file.clickAt(200, 200);
  const add = defined(file.find(".cf-add"));
  const press = new file.window.window.MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
  });

  add.dispatchEvent(press);
  expect(press.defaultPrevented).toBe(true);
  add.click();
  await flush();

  expect(file.comments()).toEqual([""]);
});
