<script setup lang="ts">
import type { MockupPins } from "../../composables/block-preview/useMockupPins";
import MockupPinCard from "./MockupPinCard.vue";

defineProps<{
  /** The tray holds the notes whose block or page was removed: each is dragged onto the page to pin it there again, or opened to be edited, resolved or deleted. */
  pins: MockupPins;
}>();

const { t } = useI18n();
</script>

<template>
  <section
    v-if="pins.tray.value.length"
    class="border-default bg-default/95 border-thin w-64 space-y-2 rounded-lg p-2 shadow-md backdrop-blur-(--dms-blur-chrome)"
    :aria-label="t('dms.mockup.pin_tray')"
    data-dms-mockup-pin-tray
  >
    <header class="px-1">
      <h2 class="text-highlighted text-xs font-semibold">
        {{ t("dms.mockup.pin_tray") }}
        <span class="text-muted ms-1 tabular-nums">
          {{ pins.tray.value.length }}
        </span>
      </h2>
      <p class="text-muted text-xs">{{ t("dms.mockup.pin_tray_hint") }}</p>
    </header>
    <ul class="max-h-64 space-y-1 overflow-y-auto">
      <li v-for="entry in pins.tray.value" :key="entry.note.id">
        <DmsRowButton
          class="cursor-grab touch-none gap-2 rounded-md px-1 py-1 text-xs select-none active:cursor-grabbing"
          :aria-expanded="pins.openId.value === entry.note.id"
          :data-dms-mockup-pin="entry.note.id"
          :data-status="entry.note.status"
          @pointerdown="pins.press(entry.note.id, $event)"
          @keydown.enter.prevent="pins.toggleCard(entry.note.id)"
          @keydown.space.prevent="pins.toggleCard(entry.note.id)"
        >
          <span
            class="bg-primary text-inverted text-3xs rounded-pill flex size-5 shrink-0 items-center justify-center rounded-bl-none font-semibold"
          >
            {{ entry.number }}
          </span>
          <span class="text-default truncate">{{ entry.note.text }}</span>
        </DmsRowButton>
        <MockupPinCard
          v-if="pins.openId.value === entry.note.id"
          class="mt-1 w-full shadow-none"
          :note="entry.note"
          :number="entry.number"
          :unsaved="pins.unsaved"
          @save="(text) => pins.setText(entry.note.id, text)"
          @resolve="pins.setStatus(entry.note.id, 'resolved')"
          @remove="pins.remove(entry.note.id)"
          @converse="pins.converse(entry.note.id)"
          @close="pins.toggleCard(entry.note.id)"
        />
      </li>
    </ul>
  </section>
</template>
