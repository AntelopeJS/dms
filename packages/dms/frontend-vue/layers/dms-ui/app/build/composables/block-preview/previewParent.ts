import type { PreviewOutboundMessage } from "../../utils/blockPreviewMessages";

function originOf(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const { origin } = new URL(url);
  return origin === "null" ? undefined : origin;
}

function parentOrigin(): string {
  return (
    originOf(window.location.ancestorOrigins?.[0]) ??
    originOf(document.referrer) ??
    window.location.origin
  );
}

/** Posts `message` to the page framing the preview, at that page's origin only. */
export function postToParent(message: PreviewOutboundMessage): void {
  if (window.parent === window) return;
  window.parent.postMessage(message, parentOrigin());
}
