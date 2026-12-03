<script setup lang="ts">
import { computed, ref } from "vue";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestPreviewTenant,
} from "../../composables/block-preview/previewNavigation";
import type { PreviewWorkspace } from "../../utils/blockPreviewMessages";
import type { MockupTenant } from "../../utils/mockupTenants";

/**
 * The workspace switcher of a mockup in SaaS mode, drawn above the sidebar's
 * menu as `saas:workspace-switcher` of dms-saas is: a trigger with the
 * workspace's initial, plan and name, and a popover listing every tenant of
 * the spec, the active one checked. dms-saas's own widget reads the signed-in
 * user's workspaces, so the mockup draws this one over `fixtures.tenants`.
 * Picking a tenant tells the embedding page, which redraws the mockup as it.
 */
const props = defineProps<{
  workspace: PreviewWorkspace;
  collapsed?: boolean;
}>();

const { t } = useI18n();
const isOpen = ref(false);
const navigationAttribute = { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" };

const current = computed(() =>
  props.workspace.tenants.find(
    (tenant) => tenant.id === props.workspace.active,
  ),
);
const popoverPlacement = computed(() =>
  props.collapsed
    ? { side: "right" as const, align: "start" as const, sideOffset: 12 }
    : { side: "bottom" as const, align: "start" as const, sideOffset: 6 },
);

function initialOf(name: string): string {
  return (name.trim()[0] ?? "?").toUpperCase();
}

function select(tenant: MockupTenant): void {
  isOpen.value = false;
  if (tenant.id !== props.workspace.active) requestPreviewTenant(tenant.id);
}
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    v-bind="navigationAttribute"
    :content="popoverPlacement"
  >
    <button
      type="button"
      class="border-default bg-elevated text-highlighted hover:border-accented relative flex items-center gap-2.5 rounded-md border text-left transition-colors duration-150"
      :class="
        collapsed ? 'size-9 justify-center p-1' : 'w-full px-2.5 py-[9px]'
      "
      :aria-label="t('dms.mockup.workspace_title')"
      data-dms-mockup-workspace-trigger
    >
      <span
        class="from-primary-500 to-primary-600 inline-flex size-[26px] shrink-0 items-center justify-center rounded-md bg-linear-to-br text-[13px] font-bold text-white"
      >
        {{ initialOf(current?.name ?? "") }}
      </span>
      <template v-if="!collapsed">
        <span class="flex min-w-0 flex-1 flex-col leading-[1.25]">
          <span
            class="text-primary font-mono text-[10px] tracking-[0.08em] uppercase"
          >
            {{ current?.plan ?? t("dms.mockup.workspace_caption") }}
          </span>
          <span
            class="text-highlighted truncate text-[13.5px] font-semibold tracking-[-0.01em]"
          >
            {{ current?.name ?? t("dms.mockup.workspace_none") }}
          </span>
        </span>
        <UIcon
          name="i-ph-caret-up-down"
          class="text-dimmed ml-auto size-4 shrink-0"
        />
      </template>
    </button>

    <template #content>
      <div
        class="flex w-72 flex-col gap-1 p-1.5"
        v-bind="navigationAttribute"
        data-dms-mockup-workspace-list
      >
        <p class="text-dimmed px-2 pt-1 pb-0.5 text-[11px]">
          {{ t("dms.mockup.workspace_title") }}
        </p>
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          <li v-for="tenant in workspace.tenants" :key="tenant.id">
            <button
              type="button"
              class="hover:bg-elevated flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors"
              :class="
                tenant.id === workspace.active
                  ? 'bg-primary/10'
                  : 'bg-transparent'
              "
              :aria-current="
                tenant.id === workspace.active ? 'true' : undefined
              "
              :data-dms-mockup-workspace="tenant.id"
              @click="select(tenant)"
            >
              <span
                class="from-primary-500 to-primary-600 inline-flex size-[22px] shrink-0 items-center justify-center rounded-[5px] bg-linear-to-br text-[11px] font-bold text-white"
                aria-hidden="true"
              >
                {{ initialOf(tenant.name) }}
              </span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="text-highlighted truncate font-medium">
                  {{ tenant.name }}
                </span>
                <span
                  v-if="tenant.plan"
                  class="text-muted truncate text-[11.5px]"
                >
                  {{ tenant.plan }}
                </span>
              </span>
              <UIcon
                v-if="tenant.id === workspace.active"
                name="i-ph-check"
                class="text-primary size-4 shrink-0"
                :aria-label="t('dms.mockup.workspace_current')"
              />
            </button>
          </li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
