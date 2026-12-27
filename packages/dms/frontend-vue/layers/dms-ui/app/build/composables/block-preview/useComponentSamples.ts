import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
} from "vue";
import { setLocalFetchAnswerer } from "../../../../../dms-core/app/utils/localFetchAnswers";
import type { PreviewBlockTypes } from "../../utils/blockPreview";
import {
  type ComponentSample,
  parseComponentSamples,
  sampleCardId,
} from "../../utils/componentSamples";
import type { JsonWritable } from "../../utils/json";
import { MOCKUP_LIST_ENDPOINT } from "../../utils/mockup";
import { createPreviewFixtureAnswers } from "../../utils/previewFixtureAnswers";

/** The samples the cards draw, and the block types their trees resolve against. */
export interface ComponentSamples {
  /** Each card's tabs, by card id, in the order the card draws them: its own sample first. A card with none draws no preview. A block type and a module component of one name are two cards, so two lists. */
  byCard: ComputedRef<ReadonlyMap<string, readonly ComponentSample[]>>;
  /** The allowlist `DmsBlockPreview` resolves a tree against, read once for every card. */
  blockTypes: Readonly<Ref<PreviewBlockTypes | undefined>>;
}

const SAMPLES_ENDPOINT = `${MOCKUP_LIST_ENDPOINT}/schema/samples`;
const BLOCK_TYPES_ENDPOINT = "/api/block-preview/types";

/**
 * Reads `GET /api/mockup/schema/samples` and the preview's block types the
 * first time the Design system tab shows (`isOpen`), in the browser, so an
 * editor opened on another mode reads neither, and answers the fixture reads
 * of every sample from their batches, as a mockup page's frame answers its
 * own: a GET under one of their fixture routes gets its rows with no request,
 * every other request goes to the network. The fixtures of a loading tab are
 * never answered, so its block stays loading. The answerer goes with the mode.
 * What a failed read left out is read again the next time the tab shows.
 */
export function useComponentSamples(
  isOpen: Readonly<Ref<boolean>>,
): ComponentSamples {
  const { $authFetch: authFetch } = useAuthFetch();
  const samples = shallowRef<ComponentSample[]>([]);
  const blockTypes = shallowRef<PreviewBlockTypes>();
  const answers = createPreviewFixtureAnswers();
  const isMounted = ref(false);
  let isRequested = false;
  let isInstalled = false;
  let isGone = false;
  onMounted(() => {
    isMounted.value = true;
  });
  watch(
    () => isMounted.value && isOpen.value,
    (isWanted) => {
      if (!isWanted || isRequested) return;
      isRequested = true;
      load().catch(() => undefined);
    },
  );
  async function load(): Promise<void> {
    const [read, types] = await Promise.all([
      authFetch<JsonWritable>(SAMPLES_ENDPOINT).catch(() => undefined),
      authFetch<PreviewBlockTypes>(BLOCK_TYPES_ENDPOINT).catch(() => undefined),
    ]);
    if (isGone) return;
    if (read === undefined || types === undefined) isRequested = false;
    if (read !== undefined) samples.value = parseComponentSamples(read) ?? [];
    const fixturesOf = (isLoading: boolean) =>
      Object.fromEntries(
        samples.value
          .filter((sample) => !!sample.loading === isLoading)
          .flatMap((sample) => Object.entries(sample.fixtures)),
      );
    answers.replace(fixturesOf(false), fixturesOf(true));
    setLocalFetchAnswerer(answers.answer);
    isInstalled = true;
    blockTypes.value = types ?? blockTypes.value;
  }
  onBeforeUnmount(() => {
    isGone = true;
    if (isInstalled) setLocalFetchAnswerer(undefined);
  });
  return {
    byCard: computed(() => {
      const tabs = new Map<string, ComponentSample[]>();
      for (const sample of samples.value) {
        const card = sampleCardId(sample);
        const own = tabs.get(card);
        if (own) own.push(sample);
        else tabs.set(card, [sample]);
      }
      return tabs;
    }),
    blockTypes,
  };
}
