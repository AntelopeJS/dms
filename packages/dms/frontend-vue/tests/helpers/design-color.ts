import type { z } from "zod";

type Json = z.core.util.JSONType;
type JsonObject = { [key: string]: Json };

/** Builds a DTCG `$type: "color"` token object from `#rrggbb`. */
export function color(hex: string, extensions?: JsonObject): Json {
  return {
    ...(extensions && { $extensions: extensions }),
    $type: "color",
    $value: {
      colorSpace: "srgb",
      components: [1, 3, 5].map(
        (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
      ),
      hex,
    },
  };
}
