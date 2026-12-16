import type { InjectionKey, Ref } from "vue";
import type { PreviewBlockTypes } from "../../utils/blockPreview";
import type { ComponentSample } from "../../utils/componentSamples";
import type { ComponentCard } from "../../utils/designComposition";
import type { MountQueue } from "../../utils/mountQueue";

/** Below this zoom a Components canvas draws every card as its name tile, and no preview mounts. */
export const PREVIEW_TILE_ZOOM = 0.35;

/** What a card of the Components canvas draws its live preview with, and when. */
export interface ComponentPreviewStage {
  /** The tabs of a card, its own sample first; none for a card that draws nothing on its own. */
  samplesOf: (card: ComponentCard) => readonly ComponentSample[];
  /** The allowlist every preview resolves its tree against. */
  blockTypes: Readonly<Ref<PreviewBlockTypes | undefined>>;
  /** The canvas's viewport: a preview mounts once its card comes near it. */
  root: Readonly<Ref<HTMLElement | null>>;
  /** Whether the canvas draws name tiles, zoomed out: no preview mounts then. */
  isTile: Readonly<Ref<boolean>>;
  /** Mounts the previews one per idle period. */
  queue: MountQueue;
}

/** Provided by the Components canvas to its block cards. */
export const COMPONENT_PREVIEWS: InjectionKey<ComponentPreviewStage> = Symbol(
  "dms-component-previews",
);
