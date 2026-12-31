import type { Ref } from "vue";
import { defaultDocument, useEventListener } from "@vueuse/core";
import { isRecord } from "#dms-core/app/entries/utils/record";
import {
  previewEscapeMessage,
  previewNavigateMessage,
  type PreviewOutboundMessage,
} from "../../utils/blockPreviewMessages";
import { mockupLinkOf, type MockupLink } from "../../utils/mockupLinks";

/** The event Inertia fires on `document` before each visit, cancelable. */
const VISIT_EVENT = "inertia:before";

/** Marks an open menu, popover or dialog of the page, which takes Escape itself. */
const DISMISSABLE_LAYER = "[data-dismissable-layer]";

const PRIMARY_BUTTON = 0;

interface PreviewLinksOptions {
  /** Whether a click picks a block instead of reaching it. */
  inspecting: Readonly<Ref<boolean>>;
  /** Hands the embedding page a message: the page to open, or Escape. */
  post: (message: PreviewOutboundMessage) => void;
}

/** What the inspector asks of the links: whether a Ctrl or ⌘ click followed one. */
export interface PreviewLinks {
  followAnchor: (event: MouseEvent) => boolean;
}

/** The part of an Inertia visit the frame reads, from its `before` event. */
interface PendingVisit {
  url: URL;
  /** Set when the router fetches the page ahead, on hover, without opening it. */
  prefetch: boolean;
}

/** The visit an Inertia `before` event announces. */
function visitOf(event: Event): PendingVisit | undefined {
  if (!(event instanceof CustomEvent) || !isRecord(event.detail)) return;
  const visit = event.detail.visit;
  if (!isRecord(visit) || !(visit.url instanceof URL)) return;
  return { url: visit.url, prefetch: visit.prefetch === true };
}

/** The page of the mockup the link under `target` opens, when it is one. */
function anchorLink(target: EventTarget | null): MockupLink | undefined {
  const anchor =
    target instanceof Element ? target.closest("a[href]") : undefined;
  const href = anchor?.getAttribute("href");
  return href ? mockupLinkOf(href, window.location.href) : undefined;
}

function isPlainClick(event: MouseEvent): boolean {
  return (
    event.button === PRIMARY_BUTTON &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/**
 * Keeps the preview on its page, as a frame of the mockup viewer: a visit to
 * another page is cancelled, and when it goes to a page of the mockup, the
 * embedding page opens that page instead. A prefetch of a hovered link is
 * cancelled and opens nothing. A plain click on a link to a page of
 * the mockup does the same while the page is not inspected; an Inertia link
 * would visit it, a plain anchor would load it in the frame. Escape is handed
 * to the embedding page when no menu or dialog of the page is open.
 */
export function usePreviewLinks(options: PreviewLinksOptions): PreviewLinks {
  function follow(link: MockupLink): void {
    options.post(previewNavigateMessage(link.page, link.record, link.state));
  }

  function onVisit(event: Event): void {
    const visit = visitOf(event);
    if (!visit || visit.url.pathname === window.location.pathname) return;
    event.preventDefault();
    if (visit.prefetch) return;
    const link = mockupLinkOf(visit.url.href, window.location.href);
    if (link) follow(link);
  }

  function onClick(event: MouseEvent): void {
    if (options.inspecting.value || !isPlainClick(event)) return;
    const link = anchorLink(event.target);
    if (!link) return;
    event.preventDefault();
    follow(link);
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    if (document.querySelector(DISMISSABLE_LAYER)) return;
    options.post(previewEscapeMessage());
  }

  useEventListener(defaultDocument, VISIT_EVENT, onVisit);
  useEventListener("click", onClick, true);
  useEventListener("keydown", onKeydown, true);

  return {
    followAnchor: (event) => {
      const link = anchorLink(event.target);
      if (link) follow(link);
      return link !== undefined;
    },
  };
}
