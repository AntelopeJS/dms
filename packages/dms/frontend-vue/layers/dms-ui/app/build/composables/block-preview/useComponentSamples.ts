import {
  computed,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  type ComputedRef,
  type Ref,
} from "vue";
import { setLocalFetchAnswerer } from "../../../../../dms-core/app/utils/localFetchAnswers";
import type { PreviewBlockTypes } from "../../utils/blockPreview";
import {
  type ComponentSample,
  parseComponentSamples,
} from "../../utils/componentSamples";
import type { JsonWritable } from "../../utils/json";
import { MOCKUP_LIST_ENDPOINT } from "../../utils/mockup";
import { createPreviewFixtureAnswers } from "../../utils/previewFixtureAnswers";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** The samples the block cards draw, and the block types their trees resolve against. */
export interface ComponentSamples {
  /** Each block type's sample, by type; a type with none draws no preview. */
  byType: ComputedRef<ReadonlyMap<string, ComponentSample>>;
  /** The allowlist `DmsBlockPreview` resolves a tree against, read once for every card. */
  blockTypes: Readonly<Ref<PreviewBlockTypes | undefined>>;
}

const SAMPLES_ENDPOINT = `${MOCKUP_LIST_ENDPOINT}/schema/samples`;
const BLOCK_TYPES_ENDPOINT = "/api/block-preview/types";

/**
 * Reads `GET /api/mockup/schema/samples` and the preview's block types once
 * the Components mode mounts, and answers the fixture reads of every sample
 * from their batches, as a mockup page's frame answers its own: a GET under
 * one of their fixture routes gets its rows with no request, every other
 * request goes to the network. The answerer goes with the mode.
 */
export function useComponentSamples(authFetch: AuthFetch): ComponentSamples {
  const samples = shallowRef<ComponentSample[]>([]);
  const blockTypes = shallowRef<PreviewBlockTypes>();
  const answers = createPreviewFixtureAnswers();
  let isInstalled = false;
  onMounted(async () => {
    const [read, types] = await Promise.all([
      authFetch<JsonWritable>(SAMPLES_ENDPOINT).catch(() => undefined),
      authFetch<PreviewBlockTypes>(BLOCK_TYPES_ENDPOINT).catch(() => undefined),
    ]);
    samples.value = parseComponentSamples(read) ?? [];
    answers.replace(
      Object.fromEntries(
        samples.value.flatMap((sample) => Object.entries(sample.fixtures)),
      ),
    );
    setLocalFetchAnswerer(answers.answer);
    isInstalled = true;
    blockTypes.value = types;
  });
  onBeforeUnmount(() => {
    if (isInstalled) setLocalFetchAnswerer(undefined);
  });
  return {
    byType: computed(
      () => new Map(samples.value.map((sample) => [sample.type, sample])),
    ),
    blockTypes,
  };
}
