<script setup lang="ts">
import type { ComponentCard } from "../../../../utils/designComposition";
import type { RegistryVariant } from "../../../../utils/designRegistry";
import { variantLabel } from "../../../../utils/designComponents";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";

/**
 * The head of an atom's inspector, which stays while its body scrolls: the
 * variant clicked on the canvas is its title, under the atom's name and the
 * component that draws it.
 */
const props = defineProps<{ card: ComponentCard; variant: RegistryVariant }>();
const { t, te } = useI18n();
const titleOf = useCardTitle();
</script>

<template>
  <header
    class="border-default border-b-thin flex items-start gap-2 px-4 pt-3 pb-2.5"
    data-dms-components-subject
  >
    <div class="flex min-w-0 flex-1 flex-col">
      <p class="text-muted truncate text-xs">
        {{ titleOf(props.card) }} ·
        <span class="text-2xs font-label">{{ props.card.source }}</span>
      </p>
      <h2
        class="text-highlighted truncate text-base font-semibold first-letter:uppercase"
        data-dms-components-inspector-title
      >
        {{ variantLabel(props.variant.atom, props.variant.variant, t, te) }}
      </h2>
    </div>
  </header>
</template>
