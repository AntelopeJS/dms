import { onScopeDispose, type Ref } from "vue";
import {
  type InstantSave,
  useInstantSave,
} from "#dms-ui/app/entries/composables/instant-save/useInstantSave";
import { useSidebarStartCollapsed } from "../../../../composables/general/useSidebarStartCollapsed";
import { useAccessibilityPreferences } from "../../../../../composables/general/useAccessibilityPreferences";
import { useInstantSaveHeader } from "#dms-ui/app/composables/layout/useInstantSaveHeader";
import { injectPageHeaderActionsHost } from "#dms-ui/app/composables/layout/usePageHeaderActions";

function usePreferenceRefs() {
  const { reduceMotion, increaseContrast, underlineLinks } =
    useAccessibilityPreferences();
  return {
    colorMode: useColorModePreference(),
    interfaceScale: useInterfaceScale(),
    sidebarStartCollapsed: useSidebarStartCollapsed(),
    reduceMotion,
    increaseContrast,
    underlineLinks,
  };
}

type PreferenceRefs = ReturnType<typeof usePreferenceRefs>;

export type AppearancePreferences = {
  [K in keyof PreferenceRefs]: PreferenceRefs[K]["value"];
};

export type AppearanceKey = keyof AppearancePreferences;

export interface AppearanceSave {
  preferences: PreferenceRefs;
  pick: <K extends AppearanceKey>(
    key: K,
    value: AppearancePreferences[K],
  ) => void;
}

const savesByHeader = new WeakMap<object, AppearanceSave>();

function createAppearanceSave(): AppearanceSave {
  const preferences = usePreferenceRefs();
  const preferenceValues: {
    [K in AppearanceKey]: Ref<AppearancePreferences[K]>;
  } = preferences;

  const instant: InstantSave<AppearancePreferences> =
    useInstantSave<AppearancePreferences>({
      read: (key) => preferenceValues[key].value,
      write: (key, value) => {
        if (value !== undefined) preferenceValues[key].value = value;
      },
      save: () => Promise.resolve(),
    });
  useInstantSaveHeader(() => instant.state.value);
  return {
    preferences,
    pick: (key, value) => instant.change(key, value),
  };
}

/**
 * The appearance preferences and their instant save, shared by the blocks of
 * the Appearance page.
 */
export function useAppearanceSave(): AppearanceSave {
  const host = injectPageHeaderActionsHost();
  const shared = host ? savesByHeader.get(host) : undefined;
  if (shared) return shared;
  const save = createAppearanceSave();
  if (host) {
    savesByHeader.set(host, save);
    onScopeDispose(() => savesByHeader.delete(host));
  }
  return save;
}
