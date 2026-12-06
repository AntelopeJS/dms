<script setup lang="ts">
import type { NavigationMenuItem } from "@nuxt/ui";
import MockupIconInput from "#dms-ui/app/entries/components/block-preview/MockupIconInput";
import {
  requestPreviewPage,
  requestSectionEdit,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  MOCKUP_SECTION_EDITING,
  useMockupSectionEditing,
} from "#dms-ui/app/entries/composables/block-preview/useMockupSectionEditing";
import { inject } from "vue";
import type { PreviewNavigation } from "#dms-ui/app/entries/utils/blockPreview";
import {
  mockupMenu,
  type MockupMenuPage,
  type MockupMenuSection,
} from "./mockupMenu";

/**
 * The sidebar's menu of a mockup, drawn under the app's own menu: the spec's
 * sections and pages, the default section under the real menu's Pages
 * header, then the pages that extend a Settings page under a Settings
 * header; while a page of a module is current, the module's pages alone,
 * as the dashboard draws a module's menu (see `mockupMenu`). Picking a page
 * tells the embedding page, which draws it. While the navigation is
 * `editable`, the spec's sections are edited in place, as in the viewer's
 * page list, each with a button that adds a page to it and an empty one over
 * a placeholder row, and each change is handed to the embedding page, which
 * writes the spec; the module and Settings rows are never edited.
 * Otherwise the menu only navigates. With `placement="footer"` it draws the sections whose
 * category is placed in the footer instead, and no button to add a section:
 * the sidebar draws that menu pinned at its bottom, as the dashboard does its
 * footer categories. It edits through the sidebar's provided
 * {@link MOCKUP_SECTION_EDITING}, shared by both menus so a drag crosses
 * them, and through its own when drawn alone.
 */
const props = defineProps<{
  navigation: PreviewNavigation;
  collapsed: boolean;
  placement?: "footer";
}>();
const openCategories = defineModel<string[]>("open", { required: true });

/** The ⋯ menu opens inside the section's header: drawn in the menu's own type, not the header's. */
const SECTION_MENU_UI = {
  content: "font-sans font-normal normal-case tracking-normal",
};
const DROP_LINE_CLASS =
  "bg-primary pointer-events-none absolute inset-x-0 h-0.5 rounded-full";

const { t } = useI18n();

const editing = inject(
  MOCKUP_SECTION_EDITING,
  () =>
    useMockupSectionEditing({
      sections: () => props.navigation.sections,
      edit: requestSectionEdit,
      t,
    }),
  true,
);

const isEditable = computed(() => props.navigation.editable === true);

const menu = computed(() =>
  mockupMenu(props.navigation, {
    defaultSection: t("menu.section.pages"),
    settingsSection: t("menu.section.settings"),
    emptySection: t("dms.mockup.section_empty"),
    select: requestPreviewPage,
  }),
);

const groups = computed(() =>
  props.placement === "footer" ? menu.value.footer : menu.value.groups,
);

function sectionOf(item: NavigationMenuItem): MockupMenuSection | undefined {
  const entry = menu.value.entries.get(String(item.id));
  return entry?.kind === "section" ? entry : undefined;
}

function pageOf(item: NavigationMenuItem): MockupMenuPage | undefined {
  const entry = menu.value.entries.get(String(item.id));
  return entry?.kind === "page" ? entry : undefined;
}

function isPageDropAt(section: number, index: number): boolean {
  const drop = editing.drop.value;
  return (
    drop?.kind === "page" && drop.section === section && drop.index === index
  );
}

function isSectionDropBefore(section: number): boolean {
  const drop = editing.drop.value;
  return drop?.kind === "section" && drop.index === section - 1;
}

/** Keeps a drop possible between rows, where the line stays where it was. */
function holdDrop(event: DragEvent): void {
  if (editing.dragging.value) event.preventDefault();
}
</script>

<template>
  <div
    v-if="placement !== 'footer' || groups.length > 0"
    @dragover="holdDrop"
    @drop="editing.dropHere"
    @dragend="editing.endDrag"
  >
    <DmsNavigationMenu
      v-model="openCategories"
      :collapsed="collapsed"
      :items="groups"
      orientation="vertical"
    >
      <template #mockup-section-label="{ item }">
        <template v-for="entry in [sectionOf(item)]" :key="entry?.section">
          <MockupIconInput
            v-if="
              entry?.category && editing.pickingIcon.value === entry.category.id
            "
            :model-value="entry.category.icon ?? ''"
            autofocus
            @update:model-value="
              entry.category && editing.setIcon(entry.category.id, $event)
            "
            @keydown.enter.prevent="editing.pickingIcon.value = undefined"
            @keydown.esc.prevent="editing.pickingIcon.value = undefined"
            @blur="editing.pickingIcon.value = undefined"
          />
          <UInput
            v-else-if="entry?.category && editing.isNaming(entry.category.id)"
            v-model="editing.draft.value"
            size="xs"
            class="w-full"
            autofocus
            :aria-label="t('dms.mockup.section_name')"
            @keydown.enter.prevent="editing.commitName"
            @keydown.esc.prevent="editing.cancelName"
            @blur="editing.commitName"
          />
          <span
            v-else-if="entry"
            class="relative block truncate"
            :draggable="isEditable && !!entry.category"
            :data-dms-preview-section="entry.category?.id ?? ''"
            data-dms-preview-section-title
            @dblclick="
              isEditable &&
              entry.category &&
              editing.startRename(entry.category)
            "
            @dragstart="
              entry.category &&
              editing.startSectionDrag($event, entry.category.id)
            "
            @dragover="editing.overSection($event, entry.section)"
          >
            <span
              v-if="isSectionDropBefore(entry.section)"
              :class="DROP_LINE_CLASS"
              class="-top-2"
              data-dms-preview-section-drop
            />
            {{ item.label }}
            <span
              v-if="entry.isEmpty && isPageDropAt(entry.section, 0)"
              :class="DROP_LINE_CLASS"
              class="-bottom-2"
              data-dms-preview-page-drop
            />
          </span>
        </template>
      </template>

      <template #mockup-empty="{ item }">
        <template v-for="entry in [sectionOf(item)]" :key="entry?.section">
          <span
            v-if="entry"
            class="border-default text-dimmed block w-full rounded-md border border-dashed px-2 py-1 font-sans text-xs font-normal tracking-normal normal-case"
            data-dms-preview-section-empty
            @dragover="editing.overSection($event, entry.section)"
          >
            {{ item.label }}
          </span>
        </template>
      </template>

      <template v-if="isEditable" #mockup-section-trailing="{ item }">
        <template v-for="entry in [sectionOf(item)]" :key="entry?.section">
          <UDropdownMenu
            v-if="entry?.category"
            :items="editing.menu(entry.category)"
            :content="editing.menuContent"
            :portal="false"
            :ui="SECTION_MENU_UI"
          >
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-ph-dots-three"
              class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              :aria-label="t('dms.mockup.section_actions')"
              data-dms-preview-section-menu
            />
          </UDropdownMenu>
          <UButton
            v-if="entry"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-plus"
            class="text-dimmed hover:text-default"
            :aria-label="t('dms.mockup.add_page')"
            :data-dms-preview-section-add-page="entry.category?.id ?? ''"
            @click="editing.addPage(entry.category?.id)"
          />
        </template>
      </template>

      <template #mockup-settings-label="{ item }">
        <span
          class="flex min-w-0 items-center gap-1.5"
          data-dms-preview-settings
        >
          <UIcon v-if="item.icon" :name="item.icon" class="size-4 shrink-0" />
          <span class="truncate">{{ item.label }}</span>
        </span>
      </template>

      <template #mockup-page="{ item, active, ui }">
        <template v-for="entry in [pageOf(item)]" :key="entry?.page">
          <span
            v-if="entry"
            class="relative flex min-w-0 flex-1 items-center [gap:inherit]"
            :draggable="isEditable"
            @dragstart="editing.startPageDrag($event, entry.page)"
            @dragover.stop="
              editing.overPage($event, entry.section, entry.index)
            "
          >
            <span
              v-if="isPageDropAt(entry.section, entry.index)"
              :class="DROP_LINE_CLASS"
              class="-top-1.5"
              data-dms-preview-page-drop
            />
            <UIcon
              :name="item.icon"
              data-slot="linkLeadingIcon"
              :class="ui.linkLeadingIcon({ active, disabled: false })"
            />
            <span data-slot="linkLabel" :class="ui.linkLabel()">
              {{ item.label }}
            </span>
            <span
              v-if="
                entry.isLast && isPageDropAt(entry.section, entry.index + 1)
              "
              :class="DROP_LINE_CLASS"
              class="-bottom-1.5"
              data-dms-preview-page-drop
            />
          </span>
        </template>
      </template>
    </DmsNavigationMenu>

    <div
      v-if="isEditable && !collapsed && !placement"
      class="border-default relative mt-3 border-t pt-3"
    >
      <span
        v-if="isSectionDropBefore(navigation.sections.length)"
        :class="DROP_LINE_CLASS"
        class="-top-1"
        data-dms-preview-section-drop
      />
      <UInput
        v-if="editing.isNaming(undefined)"
        v-model="editing.draft.value"
        size="xs"
        autofocus
        :placeholder="t('dms.mockup.section_name')"
        :aria-label="t('dms.mockup.section_name')"
        data-dms-preview-section-new-name
        @keydown.enter.prevent="editing.commitName"
        @keydown.esc.prevent="editing.cancelName"
        @blur="editing.commitName"
      />
      <UButton
        v-else
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-ph-plus"
        block
        data-dms-preview-section-new
        @click="editing.startNew"
      >
        {{ t("dms.mockup.section_new") }}
      </UButton>
    </div>
  </div>
</template>
