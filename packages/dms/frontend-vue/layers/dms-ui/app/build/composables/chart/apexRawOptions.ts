import { isObject } from "../../../../../dms-core/app/utils/type-check";
import type { UseApexChartInput } from "../../../composables/chart/useApexChart.types";

/** An options tree for Apex, one entry per key: `Value` is what an entry holds. */
export type RawOptionSection<Value = unknown> = Record<string, Value>;

const RAW_OPTION_PATH_SEPARATOR = ".";

function parseRawOptionValue(value: string): RawOptionSection[string] {
  try {
    const parsed: RawOptionSection[string] = JSON.parse(value);
    return parsed;
  } catch {
    return value;
  }
}

function isOptionSection(value: unknown): value is RawOptionSection {
  return isObject(value) && value !== null && !Array.isArray(value);
}

/** Copies each section on a dotted path, replacing the final value. */
function setOptionPath(
  options: RawOptionSection,
  path: string[],
  value: RawOptionSection[string],
): Parameters<typeof injectRawOptions>[0] {
  const [head, ...rest] = path;
  if (head === undefined) return options;
  if (rest.length === 0) return { ...options, [head]: value };
  const current = Object.hasOwn(options, head) ? options[head] : undefined;
  const section = isOptionSection(current) ? current : {};
  return { ...options, [head]: setOptionPath(section, rest, value) };
}

/** Applies raw overrides without mutating generated options. */
export function injectRawOptions(
  options: RawOptionSection,
  rawOptions: UseApexChartInput["rawOptions"],
): RawOptionSection {
  return (rawOptions ?? []).reduce(
    (merged, entry) =>
      setOptionPath(
        merged,
        entry.key.split(RAW_OPTION_PATH_SEPARATOR),
        parseRawOptionValue(entry.value),
      ),
    options,
  );
}
