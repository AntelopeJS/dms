<script setup lang="ts">
import { ref } from "vue";
import ShowcaseDemo from "../showcase/ShowcaseDemo.vue";
import ShowcaseSection from "../showcase/ShowcaseSection.vue";

const layout = ref<string | number>("comfortable");
const LAYOUTS = [
  {
    value: "comfortable",
    label: "Comfortable",
    hint: "Roomy rows with a preview.",
    icon: "i-ph-rows",
  },
  {
    value: "compact",
    label: "Compact",
    hint: "Denser rows for long lists.",
    icon: "i-ph-list-dashes",
  },
];
const layoutActions = ref<string[]>([]);
const customLayout = ref<string | number>("comfortable");
const customActions = ref<string[]>([]);
</script>

<template>
  <ShowcaseSection
    id="radio-row"
    title="DmsRadioRow"
    description="A row picked as a radio: a click on its text or frame picks it, while an interactive element (a button, a link, a `[role=button]` or a `[tabindex]` element) in its media or leading slot takes its own click."
  >
    <ShowcaseDemo label="#media · #leading with buttons" wide>
      <div class="grid gap-3">
        <div
          role="radiogroup"
          aria-label="Row layout"
          class="grid grid-cols-2 gap-3"
        >
          <DmsRadioRow
            v-for="item in LAYOUTS"
            :key="item.value"
            v-model="layout"
            name="row-layout"
            :value="item.value"
          >
            <template #media>
              <UButton
                :label="`Preview ${item.label}`"
                color="neutral"
                variant="outline"
                size="xs"
                @click="layoutActions.push(`Preview ${item.label}`)"
              />
            </template>
            <template #leading>
              <UButton
                :icon="item.icon"
                color="neutral"
                variant="ghost"
                size="xs"
                :aria-label="`About ${item.label}`"
                @click="layoutActions.push(`About ${item.label}`)"
              />
            </template>
            <template #label>{{ item.label }}</template>
            <template #description>{{ item.hint }}</template>
          </DmsRadioRow>
        </div>
        <p class="text-muted text-xs" aria-live="polite">
          Clicked: {{ layoutActions.join(", ") || "none" }}
        </p>
      </div>
    </ShowcaseDemo>
    <ShowcaseDemo label="#media · #leading with [role=button] spans" wide>
      <div class="grid gap-3">
        <div
          role="radiogroup"
          aria-label="Custom controls"
          class="grid grid-cols-2 gap-3"
        >
          <DmsRadioRow
            v-for="item in LAYOUTS"
            :key="item.value"
            v-model="customLayout"
            name="row-layout-custom"
            :value="item.value"
          >
            <template #media>
              <span
                role="button"
                tabindex="0"
                class="text-muted text-xs"
                @click="customActions.push(`Media ${item.label}`)"
                @keydown.enter.space.prevent="
                  customActions.push(`Media ${item.label}`)
                "
                >Media action {{ item.label }}</span
              >
            </template>
            <template #leading>
              <span
                role="button"
                tabindex="0"
                class="text-xs"
                @click="customActions.push(`Leading ${item.label}`)"
                @keydown.enter.space.prevent="
                  customActions.push(`Leading ${item.label}`)
                "
                >Leading action {{ item.label }}</span
              >
            </template>
            <template #label>{{ item.label }}</template>
            <template #description>{{ item.hint }}</template>
          </DmsRadioRow>
        </div>
        <p class="text-muted text-xs" aria-live="polite">
          Custom clicked: {{ customActions.join(", ") || "none" }}
        </p>
      </div>
    </ShowcaseDemo>
  </ShowcaseSection>
</template>
