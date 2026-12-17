<script setup lang="ts">
import { STUDIO_NEW_PATH } from "#dms-ui/app/entries/utils/mockupLinks";
import { TILE_ROW_INTERACTIVE_CLASS } from "#dms-ui/app/entries/utils/tileRow";
import type { KeyValueItem } from "#dms-ui/app/components/key-value-list/KeyValueList.vue";
import StageCard from "#dms-layout/app/entries/components/layout/StageCard";
import type {
  OnboardingAdministrator,
  OnboardingPlatform,
} from "../../../composables/onboarding/steps";
import StepMeta from "../StepMeta.vue";

interface ReadyStepProps {
  platform: OnboardingPlatform;
  administrator: OnboardingAdministrator;
}

interface NextAction {
  id: string;
  icon: string;
  titleKey: string;
  descriptionKey: string;
  to: string;
  isExternal?: boolean;
}

const props = defineProps<ReadyStepProps>();

const LOGIN_PATH = "/auth";

const NEXT_ACTIONS: NextAction[] = [
  {
    id: "members",
    icon: "i-ph-user-plus",
    titleKey: "page.onboarding.ready.invite_title",
    descriptionKey: "page.onboarding.ready.invite_description",
    to: "/settings/workspace/members",
  },
  {
    id: "security",
    icon: "i-ph-shield-check",
    titleKey: "page.onboarding.ready.security_title",
    descriptionKey: "page.onboarding.ready.security_description",
    to: "/settings/user/security",
  },
  {
    id: "modules",
    icon: "i-ph-squares-four",
    titleKey: "page.onboarding.ready.modules_title",
    descriptionKey: "page.onboarding.ready.modules_description",
    to: "/modules",
  },
  {
    id: "documentation",
    icon: "i-ph-book-open",
    titleKey: "page.onboarding.ready.docs_title",
    descriptionKey: "page.onboarding.ready.docs_description",
    to: "https://dms.antelopejs.com/docs/",
    isExternal: true,
  },
  {
    id: "framework-documentation",
    icon: "i-ph-stack",
    titleKey: "page.onboarding.ready.framework_docs_title",
    descriptionKey: "page.onboarding.ready.framework_docs_description",
    to: "https://framework.antelopejs.com/docs",
    isExternal: true,
  },
];

const ACTION_CLASS = `${TILE_ROW_INTERACTIVE_CLASS} w-full py-2.75 text-start text-md`;

const { t } = useI18n();
const { uniqueLocales } = useUniqueLocales();
const { siteLayoutTree } = useSiteLayout();
const dmsApp = useDmsApp();

const isOpening = ref(false);
const mainDestination = import.meta.env.DEV ? STUDIO_NEW_PATH : undefined;
const mainLabelKey =
  mainDestination === undefined
    ? "page.onboarding.ready.submit"
    : "page.onboarding.ready.submit_mockup";

const languageName = computed(
  () =>
    uniqueLocales.value.find((lang) => lang.code === props.platform.language)
      ?.name ?? props.platform.language,
);

const recapItems = computed<KeyValueItem[]>(() => [
  {
    id: "platform",
    label: t("page.onboarding.ready.recap_platform"),
    value: props.platform.name,
  },
  {
    id: "language",
    label: t("page.onboarding.ready.recap_language"),
    value: languageName.value,
  },
]);

async function open(destination?: string) {
  if (isOpening.value) return;
  isOpening.value = true;
  try {
    await dmsApp.runWithContext(() =>
      usePostLoginRedirect(
        destination ?? (() => firstAccessiblePagePath(siteLayoutTree.value)),
      ),
    );
  } catch {
    window.location.replace(LOGIN_PATH);
  }
}
</script>

<template>
  <StageCard
    width="wide"
    :title="
      $t('page.onboarding.ready.title', { platform: props.platform.name })
    "
  >
    <template #eyebrow>
      <div
        class="bg-success/10 text-success shadow-halo-xl rounded-pill mb-4 grid size-13 place-items-center"
      >
        <UIcon name="i-ph-check-bold" class="size-6.5" />
      </div>
      <StepMeta :step="3" :label="$t('page.onboarding.steps.ready')" />
    </template>

    <template #description>
      <i18n-t
        keypath="page.onboarding.ready.description"
        tag="span"
        scope="global"
      >
        <template #name>
          <b>{{ props.administrator.name }}</b>
        </template>
      </i18n-t>
    </template>

    <ul class="mt-5.5 grid gap-2">
      <li v-for="action in NEXT_ACTIONS" :key="action.id">
        <ULink
          raw
          :to="action.isExternal ? action.to : undefined"
          :external="action.isExternal"
          :target="action.isExternal ? '_blank' : undefined"
          :disabled="!action.isExternal && isOpening"
          :class="ACTION_CLASS"
          @click="action.isExternal || open(action.to)"
        >
          <DmsIconWell
            :icon="action.icon"
            :tone="action.isExternal ? 'neutral' : 'primary'"
            size="sm"
          />
          <span class="min-w-0 flex-1">
            <b class="text-highlighted block font-semibold">
              {{ $t(action.titleKey) }}
            </b>
            <small class="text-muted block text-xs">
              {{ $t(action.descriptionKey) }}
            </small>
          </span>
          <UIcon
            :name="
              action.isExternal ? 'i-ph-arrow-square-out' : 'i-ph-arrow-right'
            "
            class="text-dimmed size-4"
          />
        </ULink>
      </li>
    </ul>

    <UButton
      :label="$t(mainLabelKey)"
      :loading="isOpening"
      trailing-icon="i-ph-arrow-right"
      :ui="{ trailingIcon: 'ms-0' }"
      size="lg"
      class="mt-5.5 justify-center"
      block
      @click="open(mainDestination)"
    />

    <DmsKeyValueList class="mt-4.5" :items="recapItems" />
  </StageCard>
</template>
