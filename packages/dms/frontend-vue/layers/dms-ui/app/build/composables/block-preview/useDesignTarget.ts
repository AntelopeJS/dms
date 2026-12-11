import { computed, type Ref } from "vue";
import type { PreviewDraftAssets } from "../../utils/blockPreviewVariables";
import {
  type DesignScheme,
  type DesignSnapshot,
  draftFileUrl,
  systemFileUrl,
} from "../../utils/designSystem";
import { logoTiles, previewLogos } from "../../utils/designLogos";
import type { DesignLogoSlot } from "../../utils/designSystemEdits";
import { ownLogo } from "../../utils/designSystemView";

/**
 * Where the editor of `mockup` reads and writes the design system: every
 * read and every write names the mockup, so the development server answers
 * with the mockup's draft while one stands, else with the named system the
 * mockup uses. Fonts and logos are drawn from where the development server
 * serves that folder under the app's `base`: the draft's while a draft
 * stands, the system's while the mockup reads a system that is not the ★
 * platform one, and from the dashboard's own stylesheet, with nothing to
 * add, while it reads the ★.
 */
export function useDesignTarget(
  mockup: string,
  base: string,
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>,
) {
  const readQuery = `?mockup=${encodeURIComponent(mockup)}`;
  const served = computed((): ((file: string) => string) | undefined => {
    const current = snapshot.value;
    if (current?.draft) return (file) => draftFileUrl(base, mockup, file);
    const { system } = current ?? {};
    return system && !system.platform
      ? (file) => systemFileUrl(base, system.name, file)
      : undefined;
  });
  const servedLogo = (
    slot: DesignLogoSlot,
    scheme: DesignScheme,
  ): string | undefined => {
    const file = ownLogo(snapshot.value?.document, slot, scheme);
    return file && served.value?.(file);
  };
  const assets = computed((): PreviewDraftAssets | undefined => {
    const current = snapshot.value;
    const faces = served.value?.("faces.css");
    if (!current || !faces) return undefined;
    const logo = previewLogos(
      logoTiles(
        (slot, scheme) => ownLogo(current.document, slot, scheme) !== undefined,
        servedLogo,
      ),
    );
    const versioned = `${faces}?v=${current.version}`;
    return logo ? { faces: versioned, logo } : { faces: versioned };
  });
  return {
    readQuery,
    /** The query of a write: the same as a read's, the server writes the mockup's draft or its system. */
    writeQuery: () => readQuery,
    /** Where a write lands now: the mockup's draft while one stands or the edits are drafts, else the system read. A history entry is replayed only where it was written. */
    place: () => {
      const current = snapshot.value;
      return current?.draft || current?.edits === "draft"
        ? "draft"
        : `system:${current?.system?.name ?? ""}`;
    },
    assets,
    /** Where the logo of `slot` in `scheme` is served: the folder the snapshot reads when the development server serves it, else `project`. */
    logoUrl: (
      slot: DesignLogoSlot,
      scheme: DesignScheme,
      project: string | undefined,
    ) => (served.value ? servedLogo(slot, scheme) : project),
  };
}

export type DesignTarget = ReturnType<typeof useDesignTarget>;
