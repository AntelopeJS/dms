import { computed, type Ref } from "vue";
import type { PreviewDraftAssets } from "../../utils/blockPreviewVariables";
import {
  type DesignScheme,
  type DesignSnapshot,
  draftFileUrl,
} from "../../utils/designSystem";
import { logoTiles, previewLogos } from "../../utils/designLogos";
import type { DesignLogoSlot } from "../../utils/designSystemEdits";
import { ownLogo } from "../../utils/designSystemView";

/**
 * Where the editor of `mockup` reads and writes the design system: every
 * read names the mockup, so it reads the mockup's draft when one stands,
 * and a write names it while the project's edits are drafts. While a draft
 * stands, its fonts and logos are drawn from where the development server
 * serves the draft under the app's `base`.
 */
export function useDesignTarget(
  mockup: string,
  base: string,
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>,
) {
  const readQuery = `?mockup=${encodeURIComponent(mockup)}`;
  const isDraft = computed(() => snapshot.value?.edits === "draft");
  const draftLogo = (
    slot: DesignLogoSlot,
    scheme: DesignScheme,
  ): string | undefined => {
    const file = snapshot.value?.draft
      ? ownLogo(snapshot.value.document, slot, scheme)
      : undefined;
    return file && draftFileUrl(base, mockup, file);
  };
  const assets = computed((): PreviewDraftAssets | undefined => {
    const current = snapshot.value;
    if (!current?.draft) return undefined;
    const faces = `${draftFileUrl(base, mockup, "faces.css")}?v=${current.version}`;
    const logo = previewLogos(
      logoTiles(
        (slot, scheme) => ownLogo(current.document, slot, scheme) !== undefined,
        draftLogo,
      ),
    );
    return logo ? { faces, logo } : { faces };
  });
  return {
    readQuery,
    /** The query of a write: the mockup's draft while the edits are drafts, `design/` otherwise. */
    writeQuery: () => (isDraft.value ? readQuery : ""),
    isDraft,
    assets,
    /** Where the logo of `slot` in `scheme` is served: the draft's while a draft stands, else `project`. */
    logoUrl: (
      slot: DesignLogoSlot,
      scheme: DesignScheme,
      project: string | undefined,
    ) => (snapshot.value?.draft ? draftLogo(slot, scheme) : project),
  };
}

export type DesignTarget = ReturnType<typeof useDesignTarget>;
