// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  frame,
  host,
  mountSketch,
  settle,
  useSketchHost,
} from "./helpers/sketch-frame-host";

useSketchHost();

describe("sketch caption", () => {
  it("is labelled New component, its caption kept off screen behind a help icon whose tooltip shows it to the icon's right and which it describes (fails when the caption is drawn beside the label, the tooltip opens below the icon, or the icon loses its name or description)", async () => {
    mountSketch({ html: "<p>x</p>", height: 320, caption: "Hero idea" });
    await settle();
    expect(
      host().querySelector("[data-dms-preview-sketch-label]")?.textContent,
    ).toBe("dms.block_preview.sketch_label");
    const caption = host().querySelector("[data-dms-preview-sketch-caption]");
    expect(caption?.textContent?.trim()).toBe("Hero idea");
    expect(caption?.classList.contains("sr-only")).toBe(true);
    const help = host().querySelector<HTMLButtonElement>(
      "[data-dms-preview-sketch-help]",
    );
    expect(help?.tagName).toBe("BUTTON");
    expect(help?.getAttribute("aria-label")).toBe(
      "dms.block_preview.sketch_caption_help",
    );
    expect(help?.getAttribute("aria-describedby")).toBe(caption?.id);
    const tooltip = help?.closest("[data-tooltip]");
    expect(tooltip?.getAttribute("data-tooltip")).toBe("Hero idea");
    expect(tooltip?.getAttribute("data-tooltip-side")).toBe("right");
    expect(frame()?.getAttribute("title")).toBe("Hero idea");
  });

  it("draws no help icon and no caption when the sketch has no caption (fails when an empty tooltip is offered)", async () => {
    mountSketch({ html: "<p>x</p>", height: 320 });
    await settle();
    expect(host().querySelector("[data-dms-preview-sketch-help]")).toBeNull();
    expect(
      host().querySelector("[data-dms-preview-sketch-caption]"),
    ).toBeNull();
    expect(host().querySelector("[data-tooltip]")).toBeNull();
  });
});
