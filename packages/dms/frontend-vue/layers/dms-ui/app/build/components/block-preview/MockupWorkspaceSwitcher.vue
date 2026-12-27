<script setup lang="ts">
import { computed, ref } from "vue";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestPreviewTenant,
} from "../../composables/block-preview/previewNavigation";
import { graphemes } from "../../utils/initials";
import type { PreviewWorkspace } from "../../utils/blockPreviewMessages";
import type { MockupTenant } from "../../utils/mockupTenants";

/**
 * The workspace switcher of a mockup in SaaS mode, drawn above the sidebar's
 * menu as `saas:workspace-switcher` of dms-saas is: a trigger with the
 * workspace's initial, plan and name, and a popover listing every tenant of
 * the spec, the active one checked. dms-saas's own widget reads the signed-in
 * user's workspaces, so the mockup draws this one over `fixtures.tenants`.
 * Picking a tenant tells the embedding page, which redraws the mockup as it.
 * A `fixed` workspace, the one a spec names in `sidebar.workspace` with no
 * tenancy module, is drawn the same and opens nothing.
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
  return (graphemes(name.trim())[0] ?? "?").toUpperCase();
}

function select(tenant: MockupTenant): void {
  isOpen.value = false;
  if (tenant.id !== props.workspace.active) requestPreviewTenant(tenant.id);
}
</script>

<template>
  <UPopover
    :open="isOpen"
    v-bind="navigationAttribute"
    :content="popoverPlacement"
    @update:open="isOpen = !workspace.fixed && $event"
  >
    <DmsRowButton
      :class="[
        'border-default bg-elevated text-highlighted hover:border-accented border-thin relative gap-2.5 rounded-md duration-150',
        collapsed ? 'size-9 justify-center p-1' : 'px-2.5 py-2.25',
      ]"
      :aria-label="t('dms.mockup.workspace_title')"
      :aria-disabled="workspace.fixed ? 'true' : undefined"
      :tabindex="workspace.fixed ? -1 : undefined"
      data-dms-mockup-workspace-trigger
    >
      <span
        class="text-md inline-flex size-6.5 shrink-0 items-center justify-center rounded-md bg-(image:--dms-workspace-mark-image) font-bold text-(--dms-accent-on-fill)"
      >
        {{ initialOf(current?.name ?? "") }}
      </span>
      <template v-if="!collapsed">
        <span class="flex min-w-0 flex-1 flex-col leading-tight">
          <span
            class="dms-atom--label text-primary text-3xs font-label tracking-widest uppercase"
          >
            {{ current?.plan ?? t("dms.mockup.workspace_caption") }}
          </span>
          <span
            class="text-highlighted truncate text-sm font-semibold tracking-normal"
          >
            {{ current?.name ?? t("dms.mockup.workspace_none") }}
          </span>
        </span>
        <UIcon
          v-if="!workspace.fixed"
          name="i-ph-caret-up-down"
          class="text-dimmed ml-auto size-4 shrink-0"
        />
      </template>
    </DmsRowButton>

    <template #content>
      <div
        class="flex w-72 flex-col gap-1 p-1.5"
        v-bind="navigationAttribute"
        data-dms-mockup-workspace-list
      >
        <p class="text-dimmed text-2xs px-2 pt-1 pb-0.5">
          {{ t("dms.mockup.workspace_title") }}
        </p>
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          <li v-for="tenant in workspace.tenants" :key="tenant.id">
            <DmsRowButton
              :class="[
                'text-md gap-2.5 rounded-md px-2 py-1.5',
                tenant.id === workspace.active
                  ? 'bg-primary/10'
                  : 'bg-transparent',
              ]"
              :aria-current="
                tenant.id === workspace.active ? 'true' : undefined
              "
              :data-dms-mockup-workspace="tenant.id"
              @click="select(tenant)"
            >
              <span
                class="text-2xs inline-flex size-5.5 shrink-0 items-center justify-center rounded-sm bg-(image:--dms-workspace-mark-image) font-bold text-(--dms-accent-on-fill)"
                aria-hidden="true"
              >
                {{ initialOf(tenant.name) }}
              </span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="text-highlighted truncate font-medium">
                  {{ tenant.name }}
                </span>
                <span v-if="tenant.plan" class="text-muted truncate text-xs">
                  {{ tenant.plan }}
                </span>
              </span>
              <UIcon
                v-if="tenant.id === workspace.active"
                name="i-ph-check"
                class="text-primary size-4 shrink-0"
                :aria-label="t('dms.mockup.workspace_current')"
              />
            </DmsRowButton>
          </li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
