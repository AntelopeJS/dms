import { describe, expect, it } from "vitest";
import {
  parsePreviewOutboundMessage,
  PREVIEW_CHANNEL,
  previewDrawnMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

describe("the message that says a render is drawn", () => {
  it("is read when it names its scope as a string, and not otherwise, so a message without one never shows a frame (fails when any drawn message is taken for an acknowledgment)", () => {
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "drawn",
        scope: "orders",
      }),
    ).toEqual(previewDrawnMessage("orders"));
    expect(
      parsePreviewOutboundMessage({ channel: PREVIEW_CHANNEL, type: "drawn" }),
    ).toBeUndefined();
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "drawn",
        scope: 4,
      }),
    ).toBeUndefined();
    expect(
      parsePreviewOutboundMessage({
        channel: "another",
        type: "drawn",
        scope: "orders",
      }),
    ).toBeUndefined();
  });

  it("carries the render id when it names one, and is refused when the id is not a number (fails when two renders of one scope cannot be told apart, or a malformed id is read as an acknowledgment)", () => {
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "drawn",
        scope: "orders",
        renderId: 5,
      }),
    ).toEqual(previewDrawnMessage("orders", 5));
    expect(
      parsePreviewOutboundMessage({
        channel: PREVIEW_CHANNEL,
        type: "drawn",
        scope: "orders",
        renderId: "5",
      }),
    ).toBeUndefined();
  });
});
