import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resizeImageToBounds } from "../layers/dms-ui/app/utils/imageResize";

const bounds = { maxWidth: 512, maxHeight: 512 };
const image = (name: string, type: string) => new File(["x"], name, { type });

beforeEach(() => {
  vi.stubGlobal("createImageBitmap", async () => ({
    width: 3000,
    height: 1000,
    close: () => {},
  }));
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({ drawImage: () => {} }),
      toBlob: (done: (blob: Blob) => void, type: string) => {
        const isEncodable = type === "image/png" || type === "image/jpeg";
        done(new Blob(["x"], { type: isEncodable ? type : "image/png" }));
      },
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  { picked: "photo.jpg", type: "image/jpeg", uploaded: "photo.jpg" },
  { picked: "my.trip.webp", type: "image/webp", uploaded: "my.trip.png" },
])(
  "names the resized $picked after the data it holds, $uploaded",
  async ({ picked, type, uploaded }) => {
    const resized = await resizeImageToBounds(image(picked, type), bounds);
    expect(resized.name).toBe(uploaded);
    expect(resized.type).toBe(
      uploaded.endsWith(".png") ? "image/png" : "image/jpeg",
    );
  },
);

it.each(["image/gif", "image/avif", "image/bmp", "image/svg+xml"])(
  "leaves a file of type %s as it is (fails when it becomes a still PNG, or an SVG the browser decodes no pixels of is refused)",
  async (type) => {
    const file = image("picture", type);
    expect(await resizeImageToBounds(file, bounds)).toBe(file);
  },
);
