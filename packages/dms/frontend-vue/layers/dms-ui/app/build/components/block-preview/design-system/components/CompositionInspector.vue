<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { formatDateTime } from "#dms-core/app/utils/formatter";
import type { JsonValue } from "../../../../../../../dms-core/app/types/json";
import type { CompositionPlace } from "../../../../utils/mockupAtomUsage";
import type { MockupVersionSummary } from "../../../../utils/mockupVersions";
import { fetchStatus } from "../../../../utils/fetchStatus";
import { versionSummaryText } from "../../../../utils/versionSummary";
import {
  compositionHistoryEndpoint,
  compositionInstance,
  parseCompositionHistory,
  type MockupUses,
  type ProjectComposition,
} from "../../../../utils/projectCompositions";

/**
 * The inspector of a named composition: what it is, the props its instances
 * may give, the atoms it draws, where the mockup uses it and the custom
 * components that build those places on the real page, how a mockup places
 * it, and its own history, apart from any mockup's, whose versions restore
 * it for every place at once.
 */
const props = defineProps<{
  composition: ProjectComposition;
  places: readonly CompositionPlace[];
  /** The other mockups that use it. */
  elsewhere: readonly MockupUses[];
}>();
const emit = defineEmits<{
  goTo: [place: CompositionPlace];
  /** The composition's file changed: a version of it was restored. */
  changed: [];
}>();
const { t, te, locale } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const K = "dms.mockup.design_system";

const propRows = computed(() =>
  Object.entries(props.composition.props).map(([name, prop]) => ({
    name,
    fallback: prop.default === undefined ? "" : JSON.stringify(prop.default),
    description: prop.description,
  })),
);
const used = computed(
  () =>
    props.places.length +
    props.elsewhere.reduce((sum, entry) => sum + entry.places, 0),
);
const builders = computed(() => [
  ...new Set(props.places.flatMap((place) => place.builtBy ?? [])),
]);
const versions = shallowRef<MockupVersionSummary[]>([]);
const hasFailed = ref(false);
const restoring = ref<number>();

let lastRead = 0;

async function readHistory(): Promise<void> {
  lastRead += 1;
  const read = lastRead;
  let failure: unknown;
  const answer = await $authFetch<JsonValue>(
    compositionHistoryEndpoint(props.composition.name),
  ).catch((error: unknown) => {
    failure = error;
    return undefined;
  });
  if (read !== lastRead) return;
  hasFailed.value = failure !== undefined && fetchStatus(failure) !== 404;
  if (!hasFailed.value) versions.value = parseCompositionHistory(answer);
}

watch(
  () => props.composition,
  (composition, previous) => {
    if (composition.name !== previous?.name) {
      versions.value = [];
      hasFailed.value = false;
    }
    readHistory().catch(() => undefined);
  },
  { immediate: true },
);

async function restore(seq: number): Promise<void> {
  restoring.value = seq;
  try {
    await $authFetch(
      compositionHistoryEndpoint(props.composition.name, `/${seq}/restore`),
      { method: "POST" },
    );
    emit("changed");
    await readHistory();
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.save_failed" });
  } finally {
    restoring.value = undefined;
  }
}
</script>

<template>
  <div class="flex flex-col gap-5 px-4 py-4" data-dms-composition-inspector>
    <p
      v-if="composition.description"
      class="text-toned text-xs leading-relaxed"
    >
      {{ composition.description }}
    </p>
    <p
      v-if="composition.invalid"
      class="bg-warning/10 text-warning rounded-lg px-3 py-2 text-xs"
    >
      {{ composition.invalid }}
    </p>

    <section class="flex flex-col gap-2">
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.composition_props`) }}
      </h3>
      <p v-if="!propRows.length" class="text-muted text-xs">
        {{ t(`${K}.composition_no_props`) }}
      </p>
      <dl v-else class="flex flex-col gap-1.5">
        <div
          v-for="row in propRows"
          :key="row.name"
          class="flex flex-col"
          data-dms-composition-inspector-prop
        >
          <dt class="flex items-baseline gap-2">
            <span class="text-highlighted font-label text-xs">
              {{ row.name }}
            </span>
            <code
              v-if="row.fallback"
              class="text-muted text-2xs min-w-0 truncate"
              :title="row.fallback"
            >
              = {{ row.fallback }}
            </code>
          </dt>
          <dd v-if="row.description" class="text-muted text-xs">
            {{ row.description }}
          </dd>
        </div>
      </dl>
    </section>

    <section v-if="composition.atoms.length" class="flex flex-col gap-2">
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.made_of`) }}
      </h3>
      <ul class="flex flex-wrap gap-1">
        <li
          v-for="atom in composition.atoms"
          :key="atom"
          class="bg-elevated text-toned text-2xs font-label rounded px-1.5 py-0.5"
        >
          {{ atom }}
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-1.5">
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.composition_used`, { count: used }, used) }}
      </h3>
      <DmsRowButton
        v-for="place in places"
        :key="`${place.page}${place.pointer}`"
        class="focus-visible:bg-elevated group/usage -mx-2 w-auto rounded-lg px-2 py-1.5"
        data-dms-composition-inspector-go-to
        @click="emit('goTo', place)"
      >
        <UIcon name="i-ph-browser" class="text-muted size-4 shrink-0" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-highlighted truncate text-xs">
            {{ place.pageTitle }}
          </span>
          <span
            v-if="place.builtBy"
            class="text-muted text-2xs font-label truncate"
          >
            {{ t(`${K}.composition_built_by`, { component: place.builtBy }) }}
          </span>
        </span>
        <span
          class="text-muted group-hover/usage:text-highlighted flex shrink-0 items-center gap-1 text-xs"
        >
          {{ t(`${K}.go_to`) }}
          <UIcon name="i-ph-arrow-right" class="size-3.5" />
        </span>
      </DmsRowButton>
    </section>

    <section
      v-if="elsewhere.length"
      class="-mt-3 flex flex-col gap-1"
      data-dms-composition-inspector-elsewhere
    >
      <p
        v-for="entry in elsewhere"
        :key="entry.mockup"
        class="flex items-center gap-3 text-xs"
      >
        <UIcon name="i-ph-browsers" class="text-muted size-4 shrink-0" />
        <span class="text-toned min-w-0 flex-1 truncate">
          {{
            t(
              `${K}.composition_other_mockup`,
              { mockup: entry.mockup, count: entry.places },
              entry.places,
            )
          }}
        </span>
      </p>
    </section>

    <section class="flex flex-col gap-2" data-dms-composition-inspector-link>
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.composition_on_pages`) }}
      </h3>
      <code
        class="bg-elevated text-toned text-2xs rounded-lg px-2 py-1.5 font-mono break-all"
      >
        {{ compositionInstance(composition.name) }}
      </code>
      <p class="text-muted text-xs leading-relaxed">
        {{
          builders.length
            ? t(`${K}.composition_built_by_list`, {
                components: builders.join(", "),
              })
            : t(`${K}.composition_not_built`)
        }}
      </p>
    </section>

    <section
      class="flex flex-col gap-1.5"
      data-dms-composition-inspector-history
    >
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.composition_history`) }}
      </h3>
      <p v-if="hasFailed" class="text-error text-xs" role="alert">
        {{ t("dms.mockup.history_failed") }}
      </p>
      <p v-else-if="!versions.length" class="text-muted text-xs">
        {{ t(`${K}.composition_history_empty`) }}
      </p>
      <div
        v-for="(version, index) in versions"
        :key="version.seq"
        class="flex items-center gap-2"
        data-dms-composition-inspector-version
      >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-highlighted truncate text-xs">
            {{ versionSummaryText(version, t, te) }}
          </span>
          <span class="text-muted text-2xs">
            {{
              formatDateTime(version.at, locale, {
                dateStyle: "short",
                timeStyle: "short",
              })
            }}
          </span>
        </span>
        <span v-if="index === 0" class="text-muted shrink-0 text-xs">
          {{ t(`${K}.composition_current`) }}
        </span>
        <UButton
          v-else
          size="xs"
          color="neutral"
          variant="ghost"
          :loading="restoring === version.seq"
          :disabled="restoring !== undefined"
          data-dms-composition-inspector-restore
          @click="restore(version.seq)"
        >
          {{ t(`${K}.composition_restore`) }}
        </UButton>
      </div>
    </section>
  </div>
</template>
