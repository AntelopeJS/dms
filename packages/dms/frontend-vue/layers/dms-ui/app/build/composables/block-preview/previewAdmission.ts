import { onBeforeMount, onBeforeUnmount } from "vue";
import { HTTP_FORBIDDEN } from "../../../../../dms-core/app/utils/http-status";
import {
  fetchGate,
  LocalFetchError,
} from "../../../../../dms-core/app/utils/localFetchAnswers";
import { withoutLiveNodes } from "../../utils/blockPreview";
import type { PreviewInboundMessage } from "../../utils/blockPreviewMessages";
import { isReadMethod } from "../../utils/previewOptionRules";

const READ_ONLY = "$error.read_only_demo";

/**
 * Tells the trees of the mockup viewer's own window, posted to a frame of the
 * viewer from the dashboard's origin, from those of anyone else: the
 * `?state=` of a link, or a docs page embedding `/dms-preview`. While mounted,
 * the frame saves nothing unless the viewer rendered the tree drawn, since
 * the blocks act with the visitor's session.
 *
 * @returns What the frame draws of a message: a render of the viewer as it is.
 * One from any other window has no real block in its tree: each node is held
 * to the registered block types like any tree an embedding page writes
 */
export function useAdmission({ isMockupFrame }: { isMockupFrame?: boolean }) {
  let isViewerTree = false;
  onBeforeMount(() => {
    fetchGate.refuse = (method) => {
      if (!isViewerTree && !isReadMethod(method))
        throw new LocalFetchError(HTTP_FORBIDDEN, READ_ONLY);
    };
  });
  onBeforeUnmount(() => {
    fetchGate.refuse = undefined;
  });
  return (
    message: PreviewInboundMessage,
    event: MessageEvent,
  ): PreviewInboundMessage => {
    if (message.type !== "render") return message;
    isViewerTree =
      isMockupFrame === true && event.origin === window.location.origin;
    return isViewerTree
      ? message
      : { ...message, tree: withoutLiveNodes(message.tree) };
  };
}
