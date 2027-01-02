import { computed, type Ref } from "vue";
import type { PreviewTheme } from "../../utils/blockPreview";
import type { PreviewVariables } from "../../utils/blockPreviewMessages";
import type { MockupPageState, MockupWidth } from "../../utils/mockup";
import { activationScope, STORE_SCOPE } from "../../utils/mockupActivation";
import {
  captureKey,
  type DrawnDesign,
  findCapture,
  mockupCaptures,
} from "../../utils/mockupCaptures";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import { useMockupActivation } from "./useMockupActivation";

/** What opening a page, or the module store, in the page view is driven by. */
interface ViewerActivationOptions {
  /** The mockup's name, which its captures are kept under. */
  name: string;
  /** The page the page view's frame is handed; none while the Overview shows. */
  framePage: Readonly<Ref<MockupPageState | undefined>>;
  /** Whether the module store is drawn in place of the page. */
  isStoreOpen: Readonly<Ref<boolean>>;
  /** The tenant the page is drawn as in SaaS mode; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  /** The state the page is drawn in; none for the page itself. */
  pageState: Readonly<Ref<MockupPageStateEntry | undefined>>;
  /** What the sidebar of each page draws besides its menu, by page id, which its capture is drawn with. */
  sidebars: Readonly<Ref<ReadonlyMap<string, MockupSidebarExtras>>>;
  width: Readonly<Ref<MockupWidth>>;
  /** The URL the page view's frame loads. */
  document: Readonly<Ref<string>>;
  /** Whether a page is asked for, as the URL names one. */
  isRequested: Readonly<Ref<boolean>>;
  /** Whether the Overview has every page drawn, or given up on it. */
  isSettled: Readonly<Ref<boolean>>;
  /** Whether another view is drawn over the page view, the DB explorer. */
  isObscured: Readonly<Ref<boolean>>;
  /** The CSS variables the frames draw with, which a capture is current for. */
  variables: Readonly<Ref<PreviewVariables>>;
  /** What the frames draw of the written design, whose fingerprint a capture is current for; undefined until the design is read. */
  design: Readonly<Ref<DrawnDesign | undefined>>;
  /** The canvas's scheme, which a capture is current for. */
  scheme: Readonly<Ref<PreviewTheme>>;
}

/**
 * Opening a page, or the module store, in the page view
 * ({@link useMockupActivation}): the page's capture shows until the frame
 * says it drew it, but only a capture of what the frame draws, the page as it
 * is now, in the viewer's language, at the desktop width, with no tenant's
 * rows. The store, which no page's capture shows in its place, is opened the
 * same way, and boots the frame as a page asked for does.
 */
export function useMockupViewerActivation(options: ViewerActivationOptions) {
  const { locale } = useI18n();
  const captures = mockupCaptures(options.name);
  return useMockupActivation({
    document: options.document,
    scope: computed(() => {
      if (options.isStoreOpen.value) return STORE_SCOPE;
      const page = options.framePage.value;
      return page
        ? activationScope(
            page.id,
            options.tenant.value,
            options.pageState.value?.name,
          )
        : undefined;
    }),
    capture: computed(() => {
      const page = options.framePage.value;
      if (!page || options.isStoreOpen.value) return undefined;
      if (options.width.value !== "desktop") return undefined;
      if (options.tenant.value !== undefined) return undefined;
      const design = options.design.value;
      if (!design) return undefined;
      const key = captureKey(
        page,
        locale.value,
        {
          fingerprint: design.fingerprint,
          variables: options.variables.value,
          fixedScheme: design.fixedScheme,
        },
        options.scheme.value,
        options.sidebars.value.get(page.id),
      );
      return findCapture(captures.value, page.id, key);
    }),
    isRequested: computed(
      () => options.isRequested.value || options.isStoreOpen.value,
    ),
    isSettled: options.isSettled,
    isObscured: options.isObscured,
  });
}
