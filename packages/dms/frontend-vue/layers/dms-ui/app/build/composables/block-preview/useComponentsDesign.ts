import type { AtomSettingKey, ComponentSettings } from "@antelopejs/dms-design";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  type AtomCatalogEntry,
  type AtomName,
  ATOM_CATALOG,
  componentSettings,
  isTunedAtom,
} from "../../utils/designComponents";
import type { DesignSystem } from "./useDesignSystem";

/** One atom setting at a scope; a null value gives it back to its default. */
export interface AtomSetting {
  atom: AtomName;
  /** `*` (every instance), a role, or a role and a fill: `primary-solid`. */
  scope: string;
  key: AtomSettingKey;
  value: string | null;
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
    /** Writes one setting, in `gesture` when given: the writes of a gesture make one undo. */
    write: (setting: AtomSetting, gesture?: string): Promise<void> => {
      const { atom } = setting;
      if (!isTunedAtom(atom)) return Promise.resolve();
      const change = { kind: "atom" as const, ...setting, atom };
      return gesture === undefined
        ? design.apply(change)
        : design.applyInGesture(change, gesture);
    },
  };
}

export type ComponentsDesign = ReturnType<typeof useComponentsDesign>;

/** How long a control rests before its value is written: a drag sends a few writes, not one per pixel. */
const REST_MS = 60;

/** The Tuner's writes to `design/`. */
export interface TunerWriter {
  /** Opens a gesture: every write until `end` makes one entry of the history. */
  begin: () => void;
  end: () => void;
  /** Queues a setting, sent once its control rests; a later value of the same setting replaces it. */
  set: (setting: AtomSetting) => void;
}

/**
 * Sends the Tuner's settings, the newest value of each, once its control
 * rests. The writes of a gesture share its id, so the history keeps them as
 * one entry: a drag is one undo.
 */
export function useTunerWriter(tuning: ComponentsDesign): TunerWriter {
  const queued = new Map<
    string,
    { setting: AtomSetting; gesture: string | undefined }
  >();
  let gesture: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush(): void {
    const sent = [...queued.values()];
    queued.clear();
    for (const next of sent) {
      tuning.write(next.setting, next.gesture).catch(() => undefined);
    }
  }

  onBeforeUnmount(() => {
    clearTimeout(timer);
    flush();
  });

  return {
    begin: () => {
      gesture = crypto.randomUUID();
    },
    end: () => {
      gesture = undefined;
    },
    set: (setting) => {
      queued.set(`${setting.atom}:${setting.scope}:${setting.key}`, {
        setting,
        gesture,
      });
      clearTimeout(timer);
      timer = setTimeout(flush, REST_MS);
    },
  };
}
