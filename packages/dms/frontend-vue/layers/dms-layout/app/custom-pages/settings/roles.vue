<script setup lang="ts">
import { useTemplateRef } from "vue";
import { isString } from "#dms-core/app/utils/type-check";
import UButton from "@nuxt/ui/components/Button.vue";
import RoleEditor from "../../build/components/pages/settings/roles/RoleEditor.vue";
import RoleOwnerPanel from "../../build/components/pages/settings/roles/RoleOwnerPanel.vue";
import RolesList from "../../build/components/pages/settings/roles/RolesList.vue";
import {
  NEW_ROLE_ENTRY_ID,
  OWNER_ENTRY_ID,
  ROLE_NAME_MAX_LENGTH,
  ROLES_API_PATH,
  type RoleEditorField,
  type RoleSummary,
} from "../../build/components/pages/settings/roles/role-types";
import {
  type RolesPageData,
  useRoleEditor,
} from "../../build/components/pages/settings/roles/useRoleEditor";
import { useRolesApi } from "../../build/components/pages/settings/roles/useRolesApi";
import { usePageHeaderActions } from "#dms-ui/app/composables/layout/usePageHeaderActions";
import {
  type PermissionPreviewInput,
  usePermissionPreview,
} from "#dms-core/app/entries/composables/auth/usePermissionPreview";
import { resolveApiErrorMessage } from "#dms-core/app/composables/resolveApiError";
import { useFieldErrors } from "#dms-core/app/composables/useFieldErrors";
import { REQUIRED_MESSAGE } from "#dms-core/app/composables/useFormValidation";
import { useUnsavedChanges } from "#dms-ui/app/composables/unsaved-changes/useUnsavedChanges";
import { useActionConfirm } from "#dms-ui/app/entries/composables/confirm/useActionConfirm";

const { presentError } = useApiErrorPresenter();

interface RoleEditorHandle {
  inputOf: (field: RoleEditorField) => HTMLInputElement | undefined;
}

const NAME_REQUIRED = "$page.settings.roles.error.name_required";
const NAME_TAKEN = "$page.settings.roles.error.name_taken";
const ROLE_STALE = "$page.settings.roles.error.stale";
const ROLE_DELETE_CONFIRM_URL = `${ROLES_API_PATH}/{{row.id}}/delete-confirm`;

const api = useRolesApi();
const { t } = useI18n();
const toast = useToast();
const { confirmAction } = useActionConfirm();
const { processApiMessage } = useTranslation();

usePageHeaderActions(() =>
  h(UButton, {
    label: t("page.settings.roles.editor.new_role"),
    icon: "i-ph-plus",
    color: "neutral",
    variant: "outline",
    disabled: !capabilities.value?.canAdd,
    onClick: () => selectEntry(NEW_ROLE_ENTRY_ID),
  }),
);

const { data, error, refresh } = await useDmsAsyncData<RolesPageData | null>(
  "settings-roles-editor",
  async () => {
    const [overview, tree] = await Promise.all([
      api.fetchOverview(),
      api.fetchTree(),
    ]);
    return { overview, tree };
  },
  { default: () => null },
);

const editor = useRoleEditor(data);
const isSaving = ref(false);
const roleEditor = useTemplateRef<RoleEditorHandle>("roleEditor");

const fieldErrors = useFieldErrors<RoleEditorField>({
  fields: {
    name: () => roleEditor.value?.inputOf("name"),
    description: () => roleEditor.value?.inputOf("description"),
  },

  codes: {
    [NAME_REQUIRED]: { field: "name", message: REQUIRED_MESSAGE },
    [NAME_TAKEN]: "name",
  },
});

watch(
  () => editor.draft.value.name,
  () => fieldErrors.clear("name"),
);
watch(
  () => editor.draft.value.description,
  () => fieldErrors.clear("description"),
);

const capabilities = computed(() => data.value?.overview.capabilities);
const isReadonly = computed(() =>
  editor.isNew.value
    ? !capabilities.value?.canAdd
    : !capabilities.value?.canEdit,
);

editor.selectDefault();

async function retry(): Promise<void> {
  await refresh();
  editor.selectDefault();
}

const retryActions = computed(() => [
  {
    label: t("dms.table.load_error_retry"),
    icon: "i-ph-arrows-clockwise",
    color: "neutral" as const,
    variant: "outline" as const,
    onClick: () => void retry(),
  },
]);

const preview = usePermissionPreview();
const homepage = useHomepage();
const route = useDmsRoute();
const previewId = ref<string | null>(null);

const canPreview = computed(
  () => (capabilities.value?.canEdit ?? false) && !preview.isActive.value,
);
const previewInput = computed<PermissionPreviewInput>(() => ({
  roleId: editor.draft.value.id,
  roleName: editor.draft.value.name,
  permissions: editor.payload.value.permissions,
  unsaved: editor.isDirty.value,
  returnTo: route.path,
}));

function openPreview(): void {
  previewId.value = preview.start(previewInput.value, homepage);
}

watch(previewInput, (input) => {
  if (previewId.value) preview.update(previewId.value, input);
});

watch(
  () => editor.selectedId.value,
  () => {
    previewId.value = null;
    fieldErrors.clear();
  },
);

const { confirmLeave: confirmDiscard } = useUnsavedChanges({
  dirty: () => editor.isDirty.value && !isReadonly.value,
});

async function selectEntry(id: string): Promise<void> {
  if (id === editor.selectedId.value) return;
  if (!(await confirmDiscard())) return;
  editor.select(id);
}

/** Shows the role a change left, unless the user moved on from `entryId`. */
async function reloadAndSelect(id: string, entryId: string): Promise<void> {
  await refresh();
  if (editor.selectedId.value === entryId) editor.select(id);
}

async function runMutation(
  mutation: () => Promise<void>,
  successKey: string,
): Promise<void> {
  try {
    await mutation();
    toast.add({ title: t(successKey), color: "success" });
  } catch (error) {
    presentError(error, { fallbackKey: "error.500.description" });
  }
}

async function save(): Promise<void> {
  if (!editor.draft.value.name.trim()) {
    await fieldErrors.setError("name", processApiMessage(REQUIRED_MESSAGE));
    return;
  }
  isSaving.value = true;
  fieldErrors.clear();
  const roleId = editor.draft.value.id;
  const entryId = editor.selectedId.value;
  try {
    if (roleId) {
      await api.updateRole(roleId, editor.payload.value);
      await reloadAndSelect(roleId, entryId);
    } else {
      const created = await api.createRole(editor.payload.value);
      await reloadAndSelect(created.id, entryId);
    }
    toast.add({
      title: t(
        roleId
          ? "page.settings.roles.editor.saved"
          : "page.settings.roles.editor.created",
      ),
      color: "success",
    });
  } catch (error) {
    if (resolveApiErrorMessage(error) === ROLE_STALE) await refresh();
    isSaving.value = false;
    const isShown = editor.selectedId.value === entryId;
    if (!isShown || !(await fieldErrors.applyApiError(error)))
      presentError(error, { fallbackKey: "error.500.description" });
  } finally {
    isSaving.value = false;
  }
}

function discard(): void {
  if (!editor.selectedRole.value) {
    editor.selectDefault();
    return;
  }
  editor.reset();
}

/** The name of a copy of the role `name`, within the length the API takes. */
function copyNameOf(name: string): string {
  const key = "page.settings.roles.editor.copy_name";
  const room = ROLE_NAME_MAX_LENGTH - t(key, { name: "" }).length;
  return t(key, { name: name.slice(0, room).trimEnd() });
}

async function duplicate(): Promise<void> {
  const role = editor.selectedRole.value;
  if (!role || !(await confirmDiscard())) return;
  await runMutation(async () => {
    const created = await api.duplicateRole(role._id, copyNameOf(role.name));
    await reloadAndSelect(created.id, role._id);
  }, "page.settings.roles.editor.duplicated");
}

/** Deletes the role, moving its holders to `reassignTo` when one is picked. */
async function deleteRole(
  role: RoleSummary,
  reassignTo: string | null,
): Promise<void> {
  await api.deleteRole(role._id, { reassignTo });
  await refresh();
  editor.select(reassignTo ?? editor.roles.value[0]?._id ?? OWNER_ENTRY_ID);
  toast.add({
    title: t("page.settings.roles.editor.deleted"),
    color: "success",
  });
}

async function requestDelete(): Promise<void> {
  const role = editor.selectedRole.value;
  if (!role) return;
  await confirmAction(
    { from: ROLE_DELETE_CONFIRM_URL },
    {
      urlParams: { id: encodeURIComponent(role._id) },
      run: (values) =>
        deleteRole(
          role,
          isString(values.reassignTo) ? values.reassignTo : null,
        ),
    },
  );
}
</script>

<template>
  <div class="@container pb-16">
    <div
      v-if="data"
      class="grid items-start gap-4 @3xl:grid-cols-[256px_minmax(0,1fr)]"
    >
      <RolesList
        :roles="data.overview.roles"
        :owners="data.overview.owners"
        :total-permissions="data.overview.totalPermissions"
        :selected-id="editor.selectedId.value"
        :draft-name="editor.isNew.value ? editor.draft.value.name : null"
        @select="selectEntry"
      />
      <RoleOwnerPanel
        v-if="editor.selectedId.value === OWNER_ENTRY_ID"
        :owners="data.overview.owners"
      />
      <RoleEditor
        v-else
        ref="roleEditor"
        v-model:name="editor.draft.value.name"
        v-model:description="editor.draft.value.description"
        :is-new="editor.isNew.value"
        :member-count="editor.selectedRole.value?.memberCount ?? 0"
        :members="editor.selectedRole.value?.members ?? []"
        :areas="editor.areas.value"
        :index="editor.index.value"
        :selection="editor.selection.value"
        :saved="editor.savedIds.value"
        :auto-added="editor.autoAdded.value"
        :total-permissions="data.overview.totalPermissions"
        :can-grant="editor.canGrant"
        :readonly="isReadonly || isSaving"
        :can-duplicate="capabilities?.canAdd ?? false"
        :can-delete="capabilities?.canDelete ?? false"
        :dirty="editor.isDirty.value && !isReadonly"
        :saving="isSaving"
        :changes="editor.changes.value"
        :can-preview="canPreview"
        :name-error="fieldErrors.errors.name"
        :description-error="fieldErrors.errors.description"
        @toggle="editor.toggle"
        @save="save"
        @discard="discard"
        @duplicate="duplicate"
        @delete="requestDelete"
        @preview="openPreview"
      />
    </div>
    <DmsEmptyState
      v-else-if="error"
      variant="error"
      :title="t('dms.table.load_error_title')"
      :actions="retryActions"
    />
  </div>
</template>
