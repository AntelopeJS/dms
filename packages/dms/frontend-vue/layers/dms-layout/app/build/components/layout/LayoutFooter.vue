<script setup lang="ts">
import type { SelectItem } from "@nuxt/ui";
import { tv } from "#dms-ui/app/entries/utils/tv";
import { atomMarker, atomTheme } from "#dms-ui/app/entries/utils/atoms";
import { GITHUB_REPOSITORY_URL } from "../../utils/github-repository";

const EXTERNAL_LINK_PATTERN = /^https?:\/\//;
const DEFAULT_COPYRIGHT = "Antelope";

const { locale, setLocale, t } = useI18n();
const { loggedIn: isLoggedIn } = useDmsUserSession();
const { changeLanguage } = useUserLanguage();
const { uniqueLocales } = useUniqueLocales();
const { links } = useFooterLinks();
const { processI18n } = useTranslation();
const footer = computed(() => useDmsAppConfig().branding.footer ?? {});
const copyright = computed(() =>
  footer.value.copyright === false
    ? null
    : processI18n(footer.value.copyright ?? DEFAULT_COPYRIGHT),
);
const showsGithubStar = computed(() => footer.value.githubStar !== false);
const showsLocaleSwitcher = computed(
  () => footer.value.localeSwitcher !== false,
);

const localesOptions: SelectItem[] = uniqueLocales.value.map((lang) => ({
  label: lang.name,
  value: lang.code,
}));

function isExternal(to: string): boolean {
  return EXTERNAL_LINK_PATTERN.test(to);
}

const theme = tv({
  slots: {
    root: "border-default text-dimmed flex flex-wrap items-center gap-x-4.5 gap-y-1.5 border-t-thin px-5 py-3 text-xs max-sm:justify-center",
    link: "hover:text-highlighted transition-colors max-sm:relative max-sm:after:absolute max-sm:after:-inset-x-1 max-sm:after:-inset-y-1.5 max-sm:after:content-['']",
    star: "border-default text-muted hover:text-highlighted hover:border-accented hover:bg-elevated inline-flex h-6 items-center gap-1.5 rounded-md border-thin px-2 font-medium transition-colors max-sm:h-8",
    githubIcon: "size-3.5",
    starIcon: "size-3",
    locale: "ms-auto w-auto max-sm:ms-0",
  },
});
const ui = atomTheme("layoutFooter", theme)();

async function onLocaleChange(code: Parameters<typeof changeLanguage>[0]) {
  if (isLoggedIn.value) {
    await changeLanguage(code);
    return;
  }
  await setLocale(code);
}
</script>

<template>
  <!-- v2 .au-foot: one quiet 12.5px row, the locale switcher pushed right.
       On phones the links get a taller invisible hit area, so each stays
       easy to tap. -->
  <footer :class="ui.root()" v-bind="atomMarker({ layoutFooter: 'default' })">
    <span v-if="copyright">&copy; {{ copyright }}</span>
    <template v-for="link in links" :key="link.id">
      <ULink
        v-if="isExternal(link.to)"
        raw
        :href="link.to"
        target="_blank"
        rel="noopener noreferrer"
        :class="ui.link()"
      >
        {{ t(link.label) }}
      </ULink>
      <DmsLink v-else :to="link.to" :class="ui.link()">
        {{ t(link.label) }}
      </DmsLink>
    </template>

    <ULink
      v-if="showsGithubStar"
      raw
      :href="GITHUB_REPOSITORY_URL"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="t('empty_layout.footer.github_star_label')"
      :title="t('empty_layout.footer.github_star_label')"
      :class="ui.star()"
    >
      <UIcon
        name="i-ph-github-logo"
        :class="ui.githubIcon()"
        aria-hidden="true"
      />
      <UIcon name="i-ph-star" :class="ui.starIcon()" aria-hidden="true" />
      {{ t("empty_layout.footer.github_star") }}
    </ULink>

    <USelect
      v-if="showsLocaleSwitcher"
      :model-value="locale"
      :items="localesOptions"
      :aria-label="t('empty_layout.footer.language')"
      icon="i-ph-globe"
      trailing-icon="i-ph-caret-up-down"
      color="neutral"
      variant="ghost"
      size="sm"
      :class="ui.locale()"
      :ui="{
        base: 'text-muted hover:text-highlighted hover:bg-elevated gap-1.5 bg-transparent text-xs shadow-none ring-0 md:text-xs',
        leadingIcon: 'text-muted size-3.5',
        trailingIcon: 'text-dimmed size-3',
        value: 'text-inherit',
      }"
      @update:model-value="onLocaleChange"
    />
  </footer>
</template>
