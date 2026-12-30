<script setup lang="ts">
interface Props {
  /** The props shown, as written in a template (`tone="success"`). */
  label: string;
  /** Spans every column of the section grid. */
  wide?: boolean;
  /** Usage a reader can copy, shown under the demo. */
  code?: string;
}

const props = withDefaults(defineProps<Props>(), {
  wide: false,
});
</script>

<template>
  <div
    class="grid min-w-0 content-start gap-3"
    :class="props.wide && 'col-span-full'"
  >
    <code class="text-dimmed font-mono text-2xs leading-tight font-medium">
      {{ props.label }}
    </code>
    <slot />
    <DmsCodeSnippet
      v-if="props.code"
      :code="props.code"
      language="typescript"
    />
  </div>
</template>
