<script setup lang="ts">
import AgendaFrame from "../../build/components/agenda/AgendaFrame.vue";
import { useAgenda } from "../../build/composables/agenda/useAgenda";
import { useComponentEvent } from "#dms-core/app/composables/components/useComponentEvent";
import { useWatch } from "#dms-core/app/composables/watch/useWatch";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";
import type { FullAgendaOptions } from "../../build/composables/agenda/agendaModel";

interface FullAgendaBlockProps
  extends DefaultComponentProps, FullAgendaOptions {}

const props = withDefaults(defineProps<FullAgendaBlockProps>(), {
  weekNumbers: undefined,
  tooltips: undefined,
  create: undefined,
  toolbar: undefined,
  sidebar: undefined,
  legend: undefined,
  search: undefined,
});

useComponentEvent(props.componentId);
const { state: watchState } = useWatch(
  props.watchActions || [],
  props.componentId,
);

useAgenda(props, () => JSON.stringify(watchState.value));
</script>

<template>
  <AgendaFrame :options="props" />
</template>
