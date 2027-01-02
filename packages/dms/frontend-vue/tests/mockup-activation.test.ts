import { describe, expect, it, vi } from "vitest";
import {
  activationScope,
  nextActivation,
  renderAcknowledgments,
  type Activation,
  type ActivationEvent,
} from "../layers/dms-ui/app/entries/utils/mockupActivation";

const IDLE: Activation = { phase: "idle" };

/** The document the frame loads for a page on its fixtures. */
const PAGE_DOCUMENT = "/dms-preview?mockup=page";
/** Another document the frame loads a page in. */
const OTHER_DOCUMENT = "/dms-preview?mockup=page&other=1";

const open = (scope: string, document = PAGE_DOCUMENT): ActivationEvent => ({
  type: "open",
  scope,
  document,
});
const shown = (
  phase: "rendering" | "swapping" | "drawn",
  scope: string,
  document = PAGE_DOCUMENT,
): Activation => ({ phase, scope, document });

function after(events: ActivationEvent[], from: Activation = IDLE): Activation {
  return events.reduce(nextActivation, from);
}

describe("opening a page", () => {
  it("renders the scope it was opened with until the frame acknowledged that scope, then is drawn, and idle once the Overview shows again (fails when a page is drawn as it opens, or stays drawn under the Overview)", () => {
    const opened = after([open("orders")]);
    const drawn = after([{ type: "drawn", scope: "orders" }], opened);

    expect(opened).toEqual(shown("rendering", "orders"));
    expect(drawn).toEqual(shown("drawn", "orders"));
    expect(after([{ type: "close" }], drawn)).toEqual(IDLE);
    expect(after([{ type: "close" }], opened)).toEqual(IDLE);
  });

  it("leaves a scope that is already open as it is, so a render of the same page is no new fade (fails when every render starts the page over)", () => {
    const rendering = after([open("orders")]);
    const drawn = after([{ type: "drawn", scope: "orders" }], rendering);

    expect(nextActivation(rendering, open("orders"))).toBe(rendering);
    expect(nextActivation(drawn, open("orders"))).toBe(drawn);
  });

  it("opens another scope from a drawn page as a swap, so the page on screen stays until the new one is drawn (fails when a drawn page is sent to rendering and hidden as another opens)", () => {
    const drawn = after([open("orders"), { type: "drawn", scope: "orders" }]);

    expect(nextActivation(drawn, open("stock"))).toEqual(
      shown("swapping", "stock"),
    );
  });
});

describe("swapping and reopening a page", () => {
  it("draws a swap on the acknowledgment of the new scope alone, and an acknowledgment of the page it replaces changes nothing (fails when the old page's late acknowledgment ends the swap)", () => {
    const swapping = after([
      open("orders"),
      { type: "drawn", scope: "orders" },
      open("stock"),
    ]);

    expect(after([{ type: "drawn", scope: "orders" }], swapping)).toBe(
      swapping,
    );
    expect(after([{ type: "drawn", scope: "stock" }], swapping)).toEqual(
      shown("drawn", "stock"),
    );
  });

  it("lets a third open replace a swap by another swap, and leaves the scope being swapped in as it is (fails when a second open while swapping goes back to rendering or restarts the same swap)", () => {
    const swapping = after([
      open("orders"),
      { type: "drawn", scope: "orders" },
      open("stock"),
    ]);

    expect(nextActivation(swapping, open("stock"))).toBe(swapping);
    expect(nextActivation(swapping, open("users"))).toEqual(
      shown("swapping", "users"),
    );
  });

  it("renders a page opened from the Overview, where the frame holds a stale page, even after one was drawn (fails when an open after close swaps and shows the stale frame)", () => {
    const closed = after([
      open("orders"),
      { type: "drawn", scope: "orders" },
      { type: "close" },
    ]);

    expect(nextActivation(closed, open("stock"))).toEqual(
      shown("rendering", "stock"),
    );
  });

  it("renders a page opened in another document from a drawn page, since the new frame has drawn nothing to keep on screen (fails when a page opened in another document swaps and shows the frame as it boots)", () => {
    const drawn = after([open("orders"), { type: "drawn", scope: "orders" }]);

    expect(nextActivation(drawn, open("orders-real", OTHER_DOCUMENT))).toEqual(
      shown("rendering", "orders-real", OTHER_DOCUMENT),
    );
  });

  it("returns to idle from a swap when the Overview shows again (fails when a swap outlives the close)", () => {
    const swapping = after([
      open("orders"),
      { type: "drawn", scope: "orders" },
      open("stock"),
    ]);

    expect(after([{ type: "close" }], swapping)).toEqual(IDLE);
  });

  it("lets a second open replace the first while it renders, so only the second's acknowledgment draws the page (fails when the first scope's acknowledgment draws the second)", () => {
    const second = after([open("orders"), open("stock")]);

    expect(after([{ type: "drawn", scope: "orders" }], second)).toBe(second);
    expect(after([{ type: "drawn", scope: "stock" }], second)).toEqual(
      shown("drawn", "stock"),
    );
  });

  it("ignores an acknowledgment while nothing renders, so one that arrives late draws no page (fails when an acknowledgment turns the idle frame into a drawn one)", () => {
    const drawn = shown("drawn", "orders");

    expect(nextActivation(IDLE, { type: "drawn", scope: "orders" })).toBe(IDLE);
    expect(nextActivation(drawn, { type: "drawn", scope: "stock" })).toBe(
      drawn,
    );
  });
});

describe("the scope of what the frame draws", () => {
  it("tells a page, a tenant and a state apart, and a page from itself never (fails when a tenant or state switch keeps the frame's acknowledgment of the other, as the export's capture waits for it to clear)", () => {
    const scope = activationScope("orders", undefined);

    expect(activationScope("orders", undefined)).toBe(scope);
    expect(activationScope("stock", undefined)).not.toBe(scope);
    expect(activationScope("orders", "acme")).not.toBe(scope);
    expect(activationScope("orders", "acme")).not.toBe(
      activationScope("orders", "globex"),
    );
    expect(activationScope("orders", undefined, "empty")).not.toBe(scope);
    expect(activationScope("orders", undefined, "empty")).not.toBe(
      activationScope("orders", undefined, "error"),
    );
    expect(activationScope("orders", undefined, "empty")).toBe(
      activationScope("orders", undefined, "empty"),
    );
  });
});

describe("what the frame acknowledges", () => {
  it("tells the activation of the render posted last when the frame names its scope, and nothing for a render it was handed before (fails when the acknowledgment of the page before opens the page after)", () => {
    const told = vi.fn<(activation: string) => void>();
    const acknowledgments = renderAcknowledgments(told);

    acknowledgments.posted(
      activationScope("orders", undefined),
      "render-orders",
    );
    acknowledgments.posted(activationScope("stock", undefined), "render-stock");
    acknowledgments.drawn("render-orders");

    expect(told).not.toHaveBeenCalled();

    acknowledgments.drawn("render-stock");

    expect(told).toHaveBeenCalledExactlyOnceWith(
      activationScope("stock", undefined),
    );
  });

  it("tells again for each acknowledgment of the scope posted last, as a page reopened is drawn again (fails when an acknowledgment is told once and then dropped)", () => {
    const told = vi.fn<(activation: string) => void>();
    const acknowledgments = renderAcknowledgments(told);

    acknowledgments.posted(activationScope("orders", "acme"), "render-orders");
    acknowledgments.drawn("render-orders");
    acknowledgments.drawn("render-orders");

    expect(told).toHaveBeenCalledTimes(2);
    expect(told).toHaveBeenLastCalledWith(activationScope("orders", "acme"));
  });
});
