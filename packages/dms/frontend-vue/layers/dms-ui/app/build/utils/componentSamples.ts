import { isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTree, type PreviewTree } from "./blockPreview";
import {
  isJsonObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import {
  isPreviewFixtureBatch,
  type PreviewFixtureBatch,
} from "./previewFixtureAnswers";

/** The id of the tab a block type's own sample draws, as the samples route names it. */
export const DEFAULT_SAMPLE_ID = "default";

/** What one tab of a block type's card draws: its node on the fixtures it reads. */
export interface ComponentSample {
  /** The block type it is the sample of. */
  type: string;
  /** The tab on the card: {@link DEFAULT_SAMPLE_ID} for the type's own sample, a variant's id for each other. */
  id: string;
  /** The tab's label, on every tab of a type that has variants. */
  label?: string;
  /** Whether the tab draws its block while its data loads: its fixtures are never answered. */
  loading?: true;
  tree: PreviewTree;
  /** The fixtures of the page the tree reads, as a `render` message carries them. */
  fixtures: PreviewFixtureBatch;
}

function isSample(
  value: JsonWritable,
): value is JsonWritableObject & ComponentSample {
  return (
    isJsonObject(value) &&
    isString(value.type) &&
    isString(value.id) &&
    (value.label === undefined || isString(value.label)) &&
    (value.loading === undefined || value.loading === true) &&
    isPreviewTree(value.tree) &&
    isPreviewFixtureBatch(value.fixtures)
  );
}

/** The tab of `tabs` that `id` names: the first when `id` names none of them or is not given. */
export function shownTab(
  tabs: readonly ComponentSample[],
  id: string | undefined,
): ComponentSample | undefined {
  return tabs.find((tab) => tab.id === id) ?? tabs[0];
}

/** The tabs of `GET /api/mockup/schema/samples`, those it describes wrongly left out; none when the answer is not a JSON object with a `samples` list. */
export function parseComponentSamples(
  value: JsonWritable | undefined,
): ComponentSample[] | undefined {
  if (!isJsonObject(value) || !Array.isArray(value.samples)) return undefined;
  return value.samples.flatMap((entry) => (isSample(entry) ? [entry] : []));
}
