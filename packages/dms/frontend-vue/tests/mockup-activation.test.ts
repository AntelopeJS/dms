import { describe, expect, it, vi } from "vitest";
import {
  activationScope,
  nextActivation,
  renderAcknowledgments,
  type Activation,
  type ActivationEvent,
} from "../layers/dms-ui/app/entries/utils/mockupActivation";

const IDLE: Activation = { phase: "idle" };

function after(events: ActivationEvent[], from: Activation = IDLE): Activation {
  return events.reduce(nextActivation, from);
}

describe("opening a page", () => {
  it("renders the scope it was opened with until the frame acknowledged that scope, then is drawn, and idle once the Overview shows again (fails when a page is drawn as it opens, or stays drawn under the Overview)", () => {
    const opened = after([{ type: "open", scope: "orders" }]);
    const drawn = after([{ type: "drawn", scope: "orders" }], opened);

    expect(opened).toEqual({ phase: "rendering", scope: "orders" });
    expect(drawn).toEqual({ phase: "drawn", scope: "orders" });
    expect(after([{ type: "close" }], drawn)).toEqual(IDLE);
    expect(after([{ type: "close" }], opened)).toEqual(IDLE);
  });

  it("leaves a scope that is already open as it is, so a render of the same page is no new fade (fails when every render starts the page over)", () => {
    const rendering = after([{ type: "open", scope: "orders" }]);
    const drawn = after([{ type: "drawn", scope: "orders" }], rendering);

    expect(nextActivation(rendering, { type: "open", scope: "orders" })).toBe(
      rendering,
    );
    expect(nextActivation(drawn, { type: "open", scope: "orders" })).toBe(
      drawn,
    );
  });

  it("starts over for another scope, so the frame is hidden until it acknowledged that one (fails when a drawn page keeps showing the next one's frame)", () => {
    const drawn = after([
      { type: "open", scope: "orders" },
      { type: "drawn", scope: "orders" },
    ]);

    expect(nextActivation(drawn, { type: "open", scope: "stock" })).toEqual({
      phase: "rendering",
      scope: "stock",
    });
  });

  it("lets a second open replace the first while it renders, so only the second's acknowledgment draws the page (fails when the first scope's acknowledgment draws the second)", () => {
    const second = after([
      { type: "open", scope: "orders" },
      { type: "open", scope: "stock" },
    ]);

    expect(after([{ type: "drawn", scope: "orders" }], second)).toBe(second);
    expect(after([{ type: "drawn", scope: "stock" }], second)).toEqual({
      phase: "drawn",
      scope: "stock",
    });
  });

  it("ignores an acknowledgment while nothing renders, so one that arrives late draws no page (fails when an acknowledgment turns the idle frame into a drawn one)", () => {
    const drawn: Activation = { phase: "drawn", scope: "orders" };

    expect(nextActivation(IDLE, { type: "drawn", scope: "orders" })).toBe(IDLE);
    expect(nextActivation(drawn, { type: "drawn", scope: "stock" })).toBe(
      drawn,
    );
  });
});

describe("the scope of what the frame draws", () => {
  it("tells a page, a tenant and the use of real data apart, and a page from itself never (fails when a tenant or Real data switch keeps the frame of the other)", () => {
    const scope = activationScope("orders", undefined, false);

    expect(activationScope("orders", undefined, false)).toBe(scope);
    expect(activationScope("stock", undefined, false)).not.toBe(scope);
    expect(activationScope("orders", "acme", false)).not.toBe(scope);
    expect(activationScope("orders", undefined, true)).not.toBe(scope);
    expect(activationScope("orders", "acme", false)).not.toBe(
      activationScope("orders", "globex", false),
    );
  });
});

describe("what the frame acknowledges", () => {
  it("tells the activation of the render posted last when the frame names its scope, and nothing for a render it was handed before (fails when the acknowledgment of the page before opens the page after)", () => {
    const told = vi.fn<(activation: string) => void>();
    const acknowledgments = renderAcknowledgments(told);

    acknowledgments.posted(
      activationScope("orders", undefined, false),
      "render-orders",
    );
    acknowledgments.posted(
      activationScope("stock", undefined, false),
      "render-stock",
    );
    acknowledgments.drawn("render-orders");

    expect(told).not.toHaveBeenCalled();

    acknowledgments.drawn("render-stock");

    expect(told).toHaveBeenCalledExactlyOnceWith(
      activationScope("stock", undefined, false),
    );
  });

  it("tells again for each acknowledgment of the scope posted last, as a page reopened is drawn again (fails when an acknowledgment is told once and then dropped)", () => {
    const told = vi.fn<(activation: string) => void>();
    const acknowledgments = renderAcknowledgments(told);

    acknowledgments.posted(
      activationScope("orders", "acme", true),
      "render-orders",
    );
    acknowledgments.drawn("render-orders");
    acknowledgments.drawn("render-orders");

    expect(told).toHaveBeenCalledTimes(2);
    expect(told).toHaveBeenLastCalledWith(
      activationScope("orders", "acme", true),
    );
  });
});
