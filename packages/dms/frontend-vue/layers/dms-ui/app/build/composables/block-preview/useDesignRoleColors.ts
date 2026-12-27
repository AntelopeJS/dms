import { computed, shallowRef } from "vue";
import {
  type DesignRole,
  PALETTE_STEPS,
  type PaletteStep,
} from "../../utils/designSystem";
import type { ColorChange } from "../../utils/designColorEdits";
import {
  editedShades,
  neutralPreset,
  roleSeed,
  seedColor,
  shadeChange,
} from "../../utils/designSystemView";
import type { DesignSystem } from "./useDesignSystem";

/** A preset pick that waits for a confirmation: a role's named palette, or a neutral tile. */
export type PresetChange = Extract<ColorChange, { kind: "role" | "neutral" }>;

function presetRole(change: PresetChange): DesignRole {
  return change.kind === "neutral" ? "neutral" : change.role;
}

/**
 * The colours of each role as the inspector edits them: its eleven shades
 * as the design draws them in light, the steps edited by hand, a shade set
 * by hand, the role reset to the colour or the palette it was made from,
 * and a preset picked, which waits for `confirm` when it would replace
 * shades edited by hand.
 */
export function useDesignRoleColors(design: DesignSystem) {
  const { snapshot, shown } = design;
  const pending = shallowRef<PresetChange>();
  const document = computed(() => snapshot.value?.document);

  function shades(role: DesignRole): Partial<Record<PaletteStep, string>> {
    const light = shown.value?.light ?? {};
    return Object.fromEntries(
      PALETTE_STEPS.map((step) => [step, light[`--ui-color-${role}-${step}`]]),
    );
  }

  function color(role: DesignRole): string | undefined {
    return seedColor(document.value, role) ?? shades(role)["500"];
  }

  async function setShade(
    role: DesignRole,
    step: PaletteStep,
    hex: string,
  ): Promise<void> {
    const palette = snapshot.value?.colors[role];
    const target = { role, palette, fallback: color(role) };
    const change = shadeChange(document.value, target, step, hex);
    if (change) await design.apply(change);
  }

  async function reset(role: DesignRole): Promise<void> {
    const seed = roleSeed(document.value, role);
    if (!seed) return;
    if ("color" in seed) {
      await design.applyRoleColor(role, seed.color);
      return;
    }
    if (role !== "neutral") {
      await design.apply({ kind: "role", role, palette: seed.palette });
      return;
    }
    const preset = neutralPreset(document.value);
    await design.apply({
      kind: "neutral",
      palette: preset.kind === "palette" ? preset.name : null,
    });
  }

  async function pick(change: PresetChange): Promise<void> {
    const edited = editedShades(document.value, presetRole(change));
    if (edited.length > 0) pending.value = change;
    else await design.apply(change);
  }

  async function confirm(): Promise<void> {
    const change = pending.value;
    pending.value = undefined;
    if (change) await design.apply(change);
  }

  return {
    shades,
    color,
    edited: (role: DesignRole) => editedShades(document.value, role),
    setShade,
    reset,
    pick,
    /** The preset waiting for a confirmation, if any. */
    pending,
    confirm,
    cancel: () => (pending.value = undefined),
  };
}

export type DesignRoleColors = ReturnType<typeof useDesignRoleColors>;
