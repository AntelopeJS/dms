import { afterEach, beforeEach } from "vitest";

/** The object URLs a test made and released, by the Blob each stands for. */
export interface ObjectUrls {
  /** The URL made for each Blob, in order. */
  created: { url: string; image: Blob }[];
  revoked: string[];
}

const objectUrls: ObjectUrls = { created: [], revoked: [] };

/**
 * Gives the tests of the file the object URLs jsdom lacks: `blob:test-1`,
 * `blob:test-2`… for each Blob, every release recorded.
 */
export function stubObjectUrls(): ObjectUrls {
  beforeEach(() => {
    objectUrls.created = [];
    objectUrls.revoked = [];
    Reflect.set(URL, "createObjectURL", (image: Blob) => {
      const url = `blob:test-${objectUrls.created.length + 1}`;
      objectUrls.created.push({ url, image });
      return url;
    });
    Reflect.set(URL, "revokeObjectURL", (url: string) =>
      objectUrls.revoked.push(url),
    );
  });
  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });
  return objectUrls;
}
