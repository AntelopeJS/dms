import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";
import { COMPONENTS_CANVAS_KEYS } from "../layers/dms-ui/app/entries/utils/componentsCanvasWalk";
import {
  ATOM_CATALOG,
  choiceSettings,
} from "../layers/dms-ui/app/entries/utils/designComponents";
import {
  buildCanvasCards,
  COMPONENT_LEVELS,
} from "../layers/dms-ui/app/entries/utils/designComposition";
import { REGISTRY_FAMILIES } from "../layers/dms-ui/app/entries/utils/designRegistry";
import { DESIGN_ROLES } from "../layers/dms-ui/app/entries/utils/designSystem";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";

const K = "dms.mockup.design_system";

const ATOMS = Object.entries(ATOM_CATALOG).flatMap(([atom, entry]) =>
  entry.via === "ui" ? [{ atom, entry }] : [],
);

/** Every key the Design system tab builds from the components' own data: an atom, a role, a card, a lane, a state, a fill or a key of the canvas. */
const KEYS: readonly string[] = [
  ...ATOMS.flatMap(({ atom }) => [
    `${K}.tuner.every_${atom}`,
    `${K}.tuner.atoms_${atom}`,
  ]),
  ...ATOMS.filter(({ entry }) => entry.settings.color !== undefined).map(
    ({ atom }) => `${K}.tuner.family_${atom}`,
  ),
  ...ATOMS.flatMap(({ entry }) =>
    (entry.settings.fill ?? []).map((fill) => `${K}.value_${fill}`),
  ),
  ...ATOMS.flatMap(({ entry }) =>
    choiceSettings(entry).flatMap(({ key, values }) => [
      `${K}.tuner.choice_${key}`,
      ...values.map((value) => `${K}.value_${value}`),
    ]),
  ),
  ...DESIGN_ROLES.flatMap((role) => [
    `${K}.tuner.of_role_${role}`,
    `${K}.role_${role}`,
  ]),
  ...buildCanvasCards([], []).list.flatMap((card) =>
    "key" in card.title ? [card.title.key] : [],
  ),
  ...[...COMPONENT_LEVELS, "project"].flatMap((lane) => [
    `${K}.lane_${lane}`,
    `${K}.level_${lane}`,
  ]),
  ...REGISTRY_FAMILIES.flatMap((family) =>
    family.states.map((state) => `${K}.tuner.state_${state}`),
  ),
  ...COMPONENTS_CANVAS_KEYS.map((key) => `${K}.keys_${key.id}`),
];

const i18n = createI18n({
  legacy: false,
  locale: "en-GB",
  messages: { "en-GB": en, "fr-FR": fr },
});

const LOCALES = [
  "en-GB",
  "fr-FR",
] satisfies readonly (keyof typeof i18n.global.messages.value)[];

describe("the Design system tab's component words", () => {
  it.each(LOCALES)(
    "has a string in %s for every key its atoms, choices, roles, cards, lanes, states and keys make (fails when an inspector shows a raw key such as tuner.every_card)",
    (locale) => {
      const missing = KEYS.filter((key) => !i18n.global.te(key, locale));
      expect(missing).toEqual([]);
    },
  );
});
