import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import type { MockupVersionSummary, SummaryPhrase } from "./mockupVersions";

/**
 * The values each kind of phrase words, by kind. A kind is known to the viewer
 * when it is in this table and has a locale key `dms.mockup.history_phrase.<kind>`;
 * a phrase that misses a value its kind names is not worded.
 */
const PHRASE_VALUES = new Map(
  Object.entries({
    created: ["count"],
    pages_added: ["names", "count"],
    pages_changed: ["names", "count"],
    pages_removed: ["names", "count"],
    settings: [],
    reordered: [],
    unchanged: [],
    restored: ["number"],
    first_state: [],
    outside_change: [],
    copied: ["name"],
    created_blank: [],
    synced: ["page"],
    built_pages_added: [],
    composition_created: ["name"],
    composition_changed: ["name"],
    design_changed: ["name"],
    undo: [],
    radius: ["from", "to"],
    density: ["from", "to"],
    role: ["role", "palette"],
    neutral: ["palette"],
    neutral_default: [],
    seed: ["hex"],
    role_color: ["role", "hex"],
    shade: ["role", "step"],
    font: ["slot", "family"],
    font_default: ["slot"],
    token: ["path", "file"],
    vision: [],
    vision_removed: [],
    logo: ["mode"],
    logo_removed: ["mode"],
    atom: ["atom", "scope", "key", "value"],
    atom_default: ["atom", "scope", "key"],
    start: ["start"],
    sidebar_scheme: ["scheme"],
  } satisfies Record<string, readonly string[]>),
);

const DESIGN_SYSTEM_KEYS = "dms.mockup.design_system";

/** The locale key prefix that words the value `name` names, for the values that name something the UI already words. */
const IDENTIFIER_KEYS = new Map([
  ["role", `${DESIGN_SYSTEM_KEYS}.role_`],
  ["slot", `${DESIGN_SYSTEM_KEYS}.font_`],
  ["mode", `${DESIGN_SYSTEM_KEYS}.scheme_`],
  ["start", `${DESIGN_SYSTEM_KEYS}.start_`],
  ["scheme", `${DESIGN_SYSTEM_KEYS}.style_scheme_`],
]);

const PHRASE_SEPARATOR = " · ";

type Values = Record<string, string | number>;

/** The translate function a version's summary is worded with: the shape of vue-i18n's `t` the renderer calls. */
type Translate = (key: string, values?: Values, plural?: number) => string;

function phraseText(
  phrase: SummaryPhrase,
  t: Translate,
  te: (key: string) => boolean,
): string | undefined {
  const names = PHRASE_VALUES.get(phrase.kind);
  const key = `dms.mockup.history_phrase.${phrase.kind}`;
  if (!names || !te(key)) return undefined;
  const given = phrase.values ?? {};
  const values: Values = {};
  for (const name of names) {
    const value = given[name];
    if (value === undefined) return undefined;
    const prefix = IDENTIFIER_KEYS.get(name);
    const wordKey =
      prefix !== undefined && isString(value)
        ? `${prefix}${value.replaceAll("-", "_")}`
        : undefined;
    values[name] = wordKey !== undefined && te(wordKey) ? t(wordKey) : value;
  }
  const { count } = values;
  return isNumber(count) ? t(key, values, count) : t(key, values);
}

/**
 * What a version's summary says in the viewer's language: its phrases worded
 * and joined with " · ". A version without phrases, with a phrase of a kind
 * the viewer has no words for, or with a phrase that misses a value, shows
 * its stored English summary.
 */
export function versionSummaryText(
  version: Pick<MockupVersionSummary, "summary" | "phrases">,
  t: Translate,
  te: (key: string) => boolean,
): string {
  const { phrases } = version;
  if (!phrases?.length) return version.summary;
  const texts = phrases.map((phrase) => phraseText(phrase, t, te));
  return texts.every((text) => text !== undefined)
    ? texts.join(PHRASE_SEPARATOR)
    : version.summary;
}
