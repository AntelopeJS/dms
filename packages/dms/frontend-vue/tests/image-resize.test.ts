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
  { picked: "photo.gif", type: "image/gif", uploaded: "photo.png" },
  { picked: "my.trip.avif", type: "image/avif", uploaded: "my.trip.png" },
  { picked: "photo.jpg", type: "image/jpeg", uploaded: "photo.jpg" },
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
