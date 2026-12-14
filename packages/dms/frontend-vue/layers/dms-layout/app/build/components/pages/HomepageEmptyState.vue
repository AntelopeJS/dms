<script setup lang="ts">
import type { ButtonProps } from "@nuxt/ui";
import {
  DMS_CARD,
  atomMarker,
  atomTheme,
} from "#dms-ui/app/entries/utils/atoms";
import type { EmptyStateVariant } from "#dms-ui/app/components/empty-state/EmptyState.vue";

const NEW_MOCKUP_TARGET = "/mockups?new=1";
const DOCS_TARGET =
  "https://dms.antelopejs.com/docs/building/pages-and-components";

type Screen = "owner-empty" | "empty" | "no-access";

interface HomepageEmptyStateProps {
  /** Why the homepage has no page to show. */
  reason: "empty-project" | "no-access";
}

interface ScreenEntry {
  icon: string;
  titleKey: string;
  descriptionKey: string;
  variant: EmptyStateVariant;
}

const props = defineProps<HomepageEmptyStateProps>();

const SCREENS: Record<Screen, ScreenEntry> = {
  "owner-empty": {
    icon: "i-lucide-layout-template",
    titleKey: "page.homepage.owner_empty.title",
    descriptionKey: "page.homepage.owner_empty.description",
    variant: "no-data",
  },
  empty: {
    icon: "i-ph-tray",
    titleKey: "page.homepage.empty.title",
    descriptionKey: "page.homepage.empty.description",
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
const isOwner = useIsOwner();

const screen = computed<Screen>(() => {
  if (props.reason === "no-access") {
    return "no-access";
  }
  return isOwner.value && import.meta.env.DEV ? "owner-empty" : "empty";
});
const entry = computed(() => SCREENS[screen.value]);

const ownerActions = computed<ButtonProps[]>(() => [
  {
    label: t("page.homepage.owner_empty.create_mockup"),
    icon: "i-lucide-layout-template",
    to: NEW_MOCKUP_TARGET,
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
  screen.value === "owner-empty" ? ownerActions.value : undefined,
);

const cardUi = atomTheme("card", DMS_CARD)();
</script>

<template>
  <div
    :class="cardUi.root({ class: 'overflow-hidden' })"
    :data-dms-homepage-empty="screen"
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
