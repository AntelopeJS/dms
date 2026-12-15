<script setup lang="ts">
import type { ButtonProps } from "@nuxt/ui";
import {
  DMS_CARD,
  atomMarker,
  atomTheme,
} from "#dms-ui/app/entries/utils/atoms";
import { STUDIO_NEW_PATH } from "#dms-ui/app/entries/utils/mockupLinks";
import type { EmptyStateVariant } from "#dms-ui/app/components/empty-state/EmptyState.vue";

const DOCS_TARGET =
  "https://dms.antelopejs.com/docs/building/pages-and-components";

type Reason = "empty-project" | "no-access";

interface HomepageEmptyStateProps {
  /** Why the homepage has no page to show. */
  reason: Reason;
}

interface ScreenEntry {
  icon: string;
  titleKey: string;
  descriptionKey: string;
  variant: EmptyStateVariant;
}

const props = defineProps<HomepageEmptyStateProps>();

const SCREENS: Record<Reason, ScreenEntry> = {
  "empty-project": {
    icon: "i-lucide-layout-template",
    titleKey: "page.homepage.owner_empty.title",
    descriptionKey: "page.homepage.owner_empty.description",
    variant: "no-data",
  },
  "no-access": {
    icon: "i-ph-lock-simple",
    titleKey: "page.homepage.no_access.title",
    descriptionKey: "page.homepage.no_access.description",
    variant: "no-access",
  },
};

const { t } = useI18n();

const entry = computed(() => SCREENS[props.reason]);

const ownerActions = computed<ButtonProps[]>(() => [
  {
    label: t("page.homepage.owner_empty.create_mockup"),
    icon: "i-lucide-layout-template",
    to: STUDIO_NEW_PATH,
  },
  {
    label: t("page.homepage.owner_empty.read_docs"),
    variant: "link",
    color: "neutral",
    to: DOCS_TARGET,
    target: "_blank",
  },
]);
const actions = computed(() =>
  props.reason === "empty-project" ? ownerActions.value : undefined,
);

const cardUi = atomTheme("card", DMS_CARD)();
</script>

<template>
  <div
    :class="cardUi.root({ class: 'overflow-hidden' })"
    :data-dms-homepage-empty="reason"
    v-bind="atomMarker({ card: 'default' })"
  >
    <DmsEmptyState
      size="lg"
      :variant="entry.variant"
      :icon="entry.icon"
      :title="t(entry.titleKey)"
      :description="t(entry.descriptionKey)"
      :actions="actions"
    />
  </div>
</template>
