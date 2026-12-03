import { withoutLiveNodes } from "../../utils/blockPreview";
import type { PreviewInboundMessage } from "../../utils/blockPreviewMessages";

/**
 * What the frame draws of `message`: a render from the mockup viewer's own
 * window, a frame of the viewer from the dashboard's origin, as it is. One
 * from any other window, as a docs page embedding `/dms-preview` sends, has no
 * real block in its tree: each node is held to the registered block types like
 * any tree an embedding page writes.
 */
export function admitted(
  message: PreviewInboundMessage,
  event: MessageEvent,
  { isMockupFrame }: { isMockupFrame?: boolean },
): PreviewInboundMessage {
  const isViewer =
    isMockupFrame === true && event.origin === window.location.origin;
  if (isViewer || message.type !== "render") return message;
  return { ...message, tree: withoutLiveNodes(message.tree) };
}
