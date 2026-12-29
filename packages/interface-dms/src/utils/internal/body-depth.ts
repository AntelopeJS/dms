import { HTTPResult } from "@antelopejs/interface-api";
import { isNull, isObject } from "./type-check";

const HTTP_BAD_REQUEST = 400;

/** The deepest nesting of arrays and objects a JSON body may have, the body itself counted. */
const MAX_BODY_DEPTH = 64;

/**
 * Whether the arrays and objects below `members` nest more than `limit` levels
 * deep, `members` being the values of the level-1 container. It walks one level
 * at a time and stops at level `limit + 1`, so it neither recurses nor visits
 * what lies below that level.
 */
const nestsDeeperThan = (members: unknown[], limit: number) => {
  let level = [members];
  for (let depth = 1; level.length > 0; depth += 1) {
    if (depth > limit) return true;
    const below: unknown[][] = [];
    for (const values of level) {
      for (const value of values) {
        if (isObject(value) && !isNull(value)) below.push(Object.values(value));
      }
    }
    level = below;
  }
  return false;
};

/**
 * `body` itself, refused when it nests arrays and objects more than
 * {@link MAX_BODY_DEPTH} levels deep. It runs before a recursive reader, such
 * as a schema, which overflows the stack on a few thousand levels.
 *
 * @throws An HTTP 400 result when the body nests too deep.
 *
 * @internal
 */
export function limitBodyDepth<T>(body: T): T {
  if (
    isObject(body) &&
    !isNull(body) &&
    nestsDeeperThan(Object.values(body), MAX_BODY_DEPTH)
  ) {
    throw new HTTPResult(HTTP_BAD_REQUEST, {
      message: "$dms.refusals.body.too_deep",
      params: { maxDepth: MAX_BODY_DEPTH },
    });
  }
  return body;
}
