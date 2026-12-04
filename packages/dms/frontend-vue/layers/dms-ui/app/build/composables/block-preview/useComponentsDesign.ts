import type { AtomSettingKey, ComponentSettings } from "@antelopejs/dms-design";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  type AtomCatalogEntry,
  type AtomName,
  ATOM_CATALOG,
  componentSettings,
  isTunedAtom,
} from "../../utils/designComponents";
import type {
  AtomChange,
  DesignChange,
} from "../../utils/designSystemEdits";
import type { DesignSystem } from "./useDesignSystem";

/** One atom setting at a scope; a null value gives it back to its default. */
export interface AtomSetting {
  atom: AtomName;
  /** `*` (every instance), a role, or a role and a fill: `primary-solid`. */
  scope: string;
  key: AtomSettingKey;
  value: string | null;
}

function atomChange(setting: AtomSetting): AtomChange | undefined {
  const { atom } = setting;
  return isTunedAtom(atom)
    ? { kind: "atom", ...setting, atom }
    : undefined;
}

/**
 * The design system as the Components mode tunes it: the atom settings
 * `design/` holds, what each atom offers, the colour and ink of each role in
 * the light scheme, and the design history's undo. `revision` counts the
 * written designs read back, for the controls that hold a value until it is.
 */
export function useComponentsDesign(design: DesignSystem) {
  const settings = computed<ComponentSettings>(() =>
    componentSettings(design.snapshot.value?.document),
  );
  const revision = ref(0);
  watch(design.snapshot, () => (revision.value += 1));
  const light = computed(() => design.snapshot.value?.values.light ?? {});
  return {
    settings,
    revision,
    catalog: (atom: AtomName): AtomCatalogEntry => ATOM_CATALOG[atom],
    /** The project's step 500 of a role, as its swatch. */
    swatch: (role: string): string | undefined =>
      light.value[`--ui-color-${role}-500`],
    /** The label a solid fill of a role draws, as the design chose it. */
    ink: (role: string): string | undefined => light.value[`--ui-on-${role}`],
    canUndo: design.canUndo,
    undo: () => design.undo(),
    /** Writes settings as one change, in `gesture` when given: the writes of a gesture make one undo. */
    write: (
      settings: readonly AtomSetting[],
      gesture?: string,
    ): Promise<void> => {
      const changes = settings.flatMap((setting) => atomChange(setting) ?? []);
      const [first] = changes;
      if (!first) return Promise.resolve();
      const change: DesignChange =
        changes.length === 1 ? first : { kind: "atoms", changes };
      return gesture === undefined
        ? design.apply(change)
        : design.applyInGesture(change, gesture);
    },
    /** Draws `settings` on the design surfaces without writing them. */
    preview: (settings: readonly AtomSetting[]): Promise<void> =>
      design.preview(settings.flatMap((setting) => atomChange(setting) ?? [])),
  };
}

export type ComponentsDesign = ReturnType<typeof useComponentsDesign>;

const WRITE_DEBOUNCE_MS = 60;

/** The Tuner's writes to `design/`. */
export interface TunerWriter {
  /** Opens a gesture: its settings are drawn as they change and written once it ends, as one entry of the history. */
  begin: () => void;
  end: () => void;
  /** Queues a setting, sent once its control rests; a later value of the same setting replaces it. */
  set: (setting: AtomSetting) => void;
  /** Writes a setting picked at once, as an entry of its own, whatever gesture is open. */
  pick: (setting: AtomSetting) => void;
}

/**
 * Sends the Tuner's settings, the newest value of each. Outside a gesture a
 * setting is written once its control rests. Inside one, a drag or a held
 * key, the settings are only previewed, and written together when it ends:
 * one write and one undo per gesture, whatever the steps it went through. A
 * pick (a fill, a role, a reset) is written at once, on its own.
 */
export function useTunerWriter(tuning: ComponentsDesign): TunerWriter {
  const queued = new Map<string, AtomSetting>();
  let gesture: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush(id?: string): void {
    clearTimeout(timer);
    const sent = [...queued.values()];
    queued.clear();
    if (sent.length > 0) tuning.write(sent, id).catch(() => undefined);
  }

  function rest(id?: string): void {
    clearTimeout(timer);
    timer = setTimeout(() => flush(id), WRITE_DEBOUNCE_MS);
  }

  onBeforeUnmount(() => flush(gesture));

  return {
    begin: () => {
      clearTimeout(timer);
      gesture ??= crypto.randomUUID();
    },
    end: () => {
      if (gesture === undefined) return;
      const ended = gesture;
      gesture = undefined;
      rest(ended);
    },
    set: (setting) => {
      queued.set(`${setting.atom}:${setting.scope}:${setting.key}`, setting);
      if (gesture === undefined) rest();
      else tuning.preview([...queued.values()]).catch(() => undefined);
    },
    pick: (setting) => {
      tuning.write([setting]).catch(() => undefined);
    },
  };
}
