<script setup lang="ts">
import { computed, ref } from "vue";
import type { DesignScheme } from "../../../utils/designSystem";
import type { DesignChange } from "../../../utils/designSystemEdits";
import {
  type AdvancedToken,
  isSameColor,
  tokenValue,
} from "../../../utils/designSystemView";

/**
 * The Advanced level: every public variable of the design, searchable, with
 * its value in the canvas's scheme. A colour or a dimension is typed in
 * place and written as the project's own token, a colour in the scheme's
 * file and a dimension in both; the field goes back to the design's value
 * after any other text. A token the project set can be given back.
 */
const props = defineProps<{
  tokens: readonly AdvancedToken[];
  scheme: DesignScheme;
  disabled: boolean;
  /** Whether a change is being written, so `tokens` may be older than the last value typed. */
  isWriting: boolean;
}>();
const emit = defineEmits<{
  /** A change to write; those of one `gesture` make one undo. */
  change: [change: DesignChange, gesture?: string];
}>();
const { t } = useI18n();

const query = ref("");
const valueOf = (token: AdvancedToken): string => token[props.scheme] ?? "";

const groups = computed(() => {
  const needle = query.value.trim().toLowerCase();
  const byGroup = new Map<string, AdvancedToken[]>();
  for (const token of props.tokens) {
    if (!token.name.includes(needle)) continue;
    const group = token.name.slice(2).split("-")[0] ?? "";
    byGroup.set(group, [...(byGroup.get(group) ?? []), token]);
  }
  return [...byGroup];
});

/** Writes `text` as the value of `token`; false when it is no value, or the one the design has and keeps. */
function commit(token: AdvancedToken, text: string): boolean {
  const shown = valueOf(token);
  const value = tokenValue(token.kind, text);
  const isKept =
    !props.isWriting && (text === shown || isSameColor(text, shown));
  if (value === undefined || isKept || !token.kind) return false;
  emit("change", {
    kind: "token",
    file: token.kind === "color" ? props.scheme : "base",
    path: token.path,
    type: token.kind,
    value,
  });
  return true;
}

function blurField(event: KeyboardEvent): void {
  if (event.target instanceof HTMLInputElement) event.target.blur();
}

function onChange(token: AdvancedToken, event: Event): void {
  const field = event.target;
  if (!(field instanceof HTMLInputElement)) return;
  if (!commit(token, field.value.trim())) field.value = valueOf(token);
}

function reset(token: AdvancedToken): void {
  const gesture = crypto.randomUUID();
  for (const file of token.ownFiles) {
    const type = token.kind ?? "";
    const change = { file, path: token.path, type, value: null };
    emit("change", { kind: "token", ...change }, gesture);
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-col gap-2" data-dms-design-advanced>
    <p class="text-muted text-xs">
      {{
        t("dms.mockup.design_system.advanced_hint", { count: tokens.length })
      }}
    </p>
    <UInput
      v-model="query"
      size="sm"
      icon="i-ph-magnifying-glass"
      :placeholder="t('dms.mockup.design_system.advanced_search')"
      data-dms-design-advanced-search
    />
    <div v-for="[group, rows] in groups" :key="group" class="flex flex-col">
      <code
        class="text-dimmed border-default text-2xs border-t-thin mt-1 pt-2 pb-1"
      >
        --{{ group }}
      </code>
      <div
        v-for="token in rows"
        :key="token.name"
        class="hover:bg-elevated/60 flex items-center gap-2 rounded px-1 py-1"
        :title="token.description"
        :data-dms-design-token="token.name"
      >
        <code class="text-default text-2xs min-w-0 flex-1 truncate">
          {{ token.name }}
        </code>
        <UButton
          v-if="token.ownFiles.length > 0"
          size="xs"
          color="neutral"
          variant="soft"
          :label="t('dms.mockup.design_system.token_own')"
          trailing-icon="i-ph-arrow-counter-clockwise"
          :disabled="disabled"
          :aria-label="
            t('dms.mockup.design_system.token_reset', { name: token.name })
          "
          data-dms-design-token-reset
          @click="reset(token)"
        />
        <UBadge
          v-else-if="token.isDerived"
          size="sm"
          color="neutral"
          variant="outline"
          :label="t('dms.mockup.design_system.token_derived')"
        />
        <span
          v-if="token.kind === 'color'"
          class="ring-default size-4 shrink-0 rounded ring"
          :style="{ background: valueOf(token) }"
        />
        <UInput
          v-if="token.kind"
          size="xs"
          :ui="{
            root: 'w-28',
            base: 'ring-default focus-visible:ring-primary bg-default text-default text-2xs h-auto rounded px-1.5 py-0.5 font-label ring focus-visible:ring-2',
          }"
          :model-value="valueOf(token)"
          :aria-label="token.name"
          :disabled="disabled"
          spellcheck="false"
          @keydown.enter="blurField"
          @change="onChange(token, $event)"
        />
        <code
          v-else
          class="text-muted text-2xs w-28 truncate text-end"
          :title="valueOf(token)"
        >
          {{ valueOf(token) }}
        </code>
      </div>
    </div>
  </div>
</template>
