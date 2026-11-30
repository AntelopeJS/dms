import { describe, expect, it } from "vitest";
import {
  activationScope,
  nextActivation,
  type Activation,
  type ActivationEvent,
} from "../layers/dms-ui/app/entries/utils/mockupActivation";

const IDLE: Activation = { phase: "idle" };

function after(events: ActivationEvent[], from: Activation = IDLE): Activation {
  return events.reduce(nextActivation, from);
}

describe("opening a page", () => {
  it("renders the scope it was opened with until the frame reported it laid out, then is drawn, and idle once the Overview shows again", () => {
    const opened = after([{ type: "open", scope: "orders" }]);
    const drawn = after([{ type: "laid-out" }], opened);

    expect(opened).toEqual({ phase: "rendering", scope: "orders" });
    expect(drawn).toEqual({ phase: "drawn", scope: "orders" });
    expect(after([{ type: "close" }], drawn)).toEqual(IDLE);
    expect(after([{ type: "close" }], opened)).toEqual(IDLE);
  });

  it("leaves a scope that is already open as it is, so a render of the same page is no new fade (fails when every render starts the page over)", () => {
    const rendering = after([{ type: "open", scope: "orders" }]);
    const drawn = after([{ type: "laid-out" }], rendering);

    expect(nextActivation(rendering, { type: "open", scope: "orders" })).toBe(
      rendering,
    );
    expect(nextActivation(drawn, { type: "open", scope: "orders" })).toBe(
      drawn,
    );
  });

  it("starts over for another scope, so the frame is hidden until it laid that one out (fails when a drawn page keeps showing the next one's frame)", () => {
    const drawn = after([
      { type: "open", scope: "orders" },
      { type: "laid-out" },
    ]);

    expect(nextActivation(drawn, { type: "open", scope: "stock" })).toEqual({
      phase: "rendering",
      scope: "stock",
    });
  });

  it("lets a second open replace the first while it renders, so the layout that follows is the second's (fails when the first scope is drawn)", () => {
    const next = after([
      { type: "open", scope: "orders" },
      { type: "open", scope: "stock" },
      { type: "laid-out" },
    ]);

    expect(next).toEqual({ phase: "drawn", scope: "stock" });
  });

  it("ignores a layout while nothing renders, so a report that arrives late draws no page (fails when a layout turns the idle frame into a drawn one)", () => {
    const drawn: Activation = { phase: "drawn", scope: "orders" };

    expect(nextActivation(IDLE, { type: "laid-out" })).toBe(IDLE);
    expect(nextActivation(drawn, { type: "laid-out" })).toBe(drawn);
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
