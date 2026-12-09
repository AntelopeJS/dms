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

/** What a block type's card draws: its node on the fixtures it reads. */
export interface ComponentSample {
  /** The block type it is the sample of. */
  type: string;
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
    isPreviewTree(value.tree) &&
    isPreviewFixtureBatch(value.fixtures)
  );
}

/** The samples of `GET /api/mockup/schema/samples`, those it describes wrongly left out; none when the answer is not a JSON object with a `samples` list. */
export function parseComponentSamples(
  value: JsonWritable | undefined,
): ComponentSample[] | undefined {
  if (!isJsonObject(value) || !Array.isArray(value.samples)) return undefined;
  return value.samples.flatMap((entry) => (isSample(entry) ? [entry] : []));
}
