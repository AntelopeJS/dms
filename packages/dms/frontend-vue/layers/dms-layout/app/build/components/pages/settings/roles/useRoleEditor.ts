import { watch, type Ref } from "vue";
import { useNavBadges } from "#dms-ui/app/entries/composables/navigation/useNavBadges";
import {
  buildPermissionAreas,
  buildPermissionIndex,
  clickPermission,
  diffPermissions,
  grantableBy,
  keepGrantedAutoAdded,
} from "./role-permissions";
import {
  NEW_ROLE_ENTRY_ID,
  OWNER_ENTRY_ID,
  type RoleDraft,
  type RolePermissionNode,
  type RolesOverview,
  type RoleSummary,
} from "./role-types";

const OWNER_ROW = 1;
const ROLES_PAGE_ID = "settings.workspace.roles";

/** What the roles page loads: the roles and the permission tree. */
export interface RolesPageData {
  overview: RolesOverview;
  tree: RolePermissionNode[];
}

const NAMED_MEMBERS_LIMIT = 2;

/** What a new role starts with, when its creator may grant it: "Read through an AI agent". */
const NEW_ROLE_PERMISSIONS = ["mcp.read"];

function draftOf(
  role: RoleSummary | null,
  newRolePermissions: string[] = [],
): RoleDraft {
  return {
    id: role?._id ?? null,
    name: role?.name ?? "",
    description: role?.description ?? "",
    permissions: [...(role?.permissions ?? newRolePermissions)],
    updatedAt: role?.updatedAt,
  };
}

/** Whether an edited role differs from the role as it was saved. */
function isEdited(edited: RoleDraft, saved: RoleDraft): boolean {
  const { added, removed } = diffPermissions(
    saved.permissions,
    new Set(edited.permissions),
  );
  return (
    edited.name !== saved.name ||
    edited.description !== saved.description ||
    added.length > 0 ||
    removed.length > 0
  );
}

/** The edits made over `previous`, carried over `next`, the role saved since. */
function carryEdits(
  edited: RoleDraft,
  previous: RoleDraft,
  next: RoleDraft,
): RoleDraft {
  const { added, removed } = diffPermissions(
    previous.permissions,
    new Set(edited.permissions),
  );
  const isRemoved = new Set(removed);
  return {
    ...next,
    name: edited.name === previous.name ? next.name : edited.name,
    description:
      edited.description === previous.description
        ? next.description
        : edited.description,
    permissions: [...new Set([...next.permissions, ...added])].filter(
      (id) => !isRemoved.has(id),
    ),
  };
}

/** What the change summary of the save bar is computed from. */
interface RoleChangeSource {
  draft: Ref<RoleDraft>;
  saved: Ref<RoleDraft>;
  selection: Ref<Set<string>>;
  selectedRole: Ref<RoleSummary | null>;
  isNew: Ref<boolean>;
}

function appliesToLabel(
  role: RoleSummary | null,
  t: ReturnType<typeof useI18n>["t"],
): string | undefined {
  if (!role || role.memberCount === 0) return undefined;
  if (role.memberCount > NAMED_MEMBERS_LIMIT) {
    return t("page.settings.roles.editor.applies_to_count", role.memberCount);
  }
  const names = role.members.map((member) => member.name).join(", ");
  return t("page.settings.roles.editor.applies_to", { names });
}

/** Whether the draft differs from the saved role, and how, for the save bar. */
function useRoleChanges(source: RoleChangeSource) {
  const { t } = useI18n();
  const diff = computed(() =>
    diffPermissions(source.saved.value.permissions, source.selection.value),
  );
  const isNameChanged = computed(
    () => source.draft.value.name !== source.saved.value.name,
  );
  const isDescriptionChanged = computed(
    () => source.draft.value.description !== source.saved.value.description,
  );
  const isDirty = computed(
    () =>
      source.isNew.value ||
      isNameChanged.value ||
      isDescriptionChanged.value ||
      diff.value.added.length > 0 ||
      diff.value.removed.length > 0,
  );
  const changes = computed(() =>
    [
      isNameChanged.value && t("page.settings.roles.editor.changed_name"),
      isDescriptionChanged.value &&
        t("page.settings.roles.editor.changed_description"),
      diff.value.added.length > 0 &&
        t("page.settings.roles.editor.changed_added", diff.value.added.length),
      diff.value.removed.length > 0 &&
        t(
          "page.settings.roles.editor.changed_removed",
          diff.value.removed.length,
        ),
      appliesToLabel(source.selectedRole.value, t),
    ].filter((label): label is string => Boolean(label)),
  );
  return { isDirty, changes };
}

/**
 * State of the roles editor: which entry is selected, the draft being edited,
 * its permission selection and how it differs from the saved role. A role saved
 * elsewhere updates the draft, which keeps only the edits made to it here.
 */
export function useRoleEditor(data: Ref<RolesPageData | null>) {
  const { processI18n } = useTranslation();

  const selectedId = ref<string>(OWNER_ENTRY_ID);
  const draft = ref<RoleDraft>(draftOf(null));
  const selection = ref<Set<string>>(new Set());
  const autoAdded = ref<Map<string, string[]>>(new Map());

  const roles = computed(() => data.value?.overview.roles ?? []);

  const { setNavBadge } = useNavBadges();
  watch(
    () => data.value?.overview.roles.length,
    (count) => {
      if (count !== undefined) {
        setNavBadge(ROLES_PAGE_ID, String(count + OWNER_ROW));
      }
    },
    { immediate: true },
  );

  const tree = computed(() => data.value?.tree ?? []);
  const index = computed(() => buildPermissionIndex(tree.value));
  const areas = computed(() => buildPermissionAreas(tree.value, processI18n));
  const selectedRole = computed(
    () => roles.value.find((role) => role._id === selectedId.value) ?? null,
  );
  const isNew = computed(() => selectedId.value === NEW_ROLE_ENTRY_ID);
  const grantable = computed(() => {
    const ids = data.value?.overview.grantable;
    return ids ? new Set(ids) : null;
  });
  const newRolePermissions = computed(() =>
    NEW_ROLE_PERMISSIONS.filter(grantableBy(grantable.value, new Set())),
  );
  const saved = computed(() =>
    draftOf(selectedRole.value, newRolePermissions.value),
  );
  const savedIds = computed(() => new Set(saved.value.permissions));
  const { isDirty, changes } = useRoleChanges({
    draft,
    saved,
    selection,
    selectedRole,
    isNew,
  });

  const canGrant = (id: string) =>
    grantableBy(grantable.value, savedIds.value)(id);

  function reset(): void {
    draft.value = { ...saved.value };
    selection.value = new Set(saved.value.permissions);
    autoAdded.value = new Map();
  }

  function select(id: string): void {
    selectedId.value = id;
    reset();
  }

  function selectDefault(): void {
    const [first] = roles.value;
    select(first?._id ?? OWNER_ENTRY_ID);
  }

  function toggle(id: string, checked: boolean): void {
    const nextAutoAdded = new Map(autoAdded.value);
    nextAutoAdded.delete(id);
    const click = clickPermission(
      index.value,
      selection.value,
      id,
      checked,
      canGrant,
    );
    selection.value = click.selection;
    if (click.autoAdded.length > 0) nextAutoAdded.set(id, click.autoAdded);
    autoAdded.value = keepGrantedAutoAdded(nextAutoAdded, selection.value);
  }

  const payload = computed<RoleDraft>(() => ({
    ...draft.value,
    permissions: [...selection.value],
  }));

  watch(saved, (next, previous) => {
    if (previous.id === null || previous.id !== selectedId.value) return;
    if (next.id === null) {
      if (!isEdited(payload.value, previous)) selectDefault();
      return;
    }
    draft.value = carryEdits(payload.value, previous, next);
    selection.value = new Set(draft.value.permissions);
    autoAdded.value = keepGrantedAutoAdded(autoAdded.value, selection.value);
  });

  return {
    selectedId,
    selectedRole,
    draft,
    selection,
    autoAdded,
    roles,
    index,
    areas,
    isNew,
    savedIds,
    isDirty,
    changes,
    payload,
    canGrant,
    reset,
    select,
    selectDefault,
    toggle,
  };
}
