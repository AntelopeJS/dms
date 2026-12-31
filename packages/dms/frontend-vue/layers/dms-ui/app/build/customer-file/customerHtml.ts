import { escapeChartText as escapeHtml } from "../../composables/chart/escapeChartText";
import {
  type CustomerFileData,
  type CustomerImage,
  FILE_DATA_ID,
  FILE_ROOT_ID,
  IMAGE_ID_PREFIX,
} from "./customerFile";
import { type CustomerLive, LIVE_DATA_ID } from "./customerLive";

/** The viewer the file runs, bundled apart, with the hash a policy allows each part by. */
export interface CustomerFileViewer {
  script: string;
  style: string;
  scriptHash: string;
  styleHash: string;
  /** The product's icon, as a data URL. */
  icon: string;
}

/** `data` as JSON no text of which can close the script element that holds it. */
const inlineJson = (data: CustomerFileData | CustomerLive) =>
  JSON.stringify(data).replaceAll("<", String.raw`\u003c`);

/** The elements that hold the images of the file, after its viewer: a data URL holds no `<`, so none can close its element. */
const imageElements = (images: ReadonlyMap<CustomerImage, string>) =>
  [...images]
    .map(
      ([key, url]) =>
        `<script type="text/plain" id="${IMAGE_ID_PREFIX}${key}">${url.replaceAll("<", "")}</script>`,
    )
    .join("\n");

/**
 * The one HTML file a customer opens. Its policy lets it run the viewer's own
 * script and style and show the pictures in it, and reach nothing else: it
 * makes no request, whatever a title or a comment holds. Each image sits in
 * an element of its own after the viewer, which reads it only once it shows
 * it, so the file opens before its images are read. Shown `live` on the
 * staging Studio, it holds no image and starts with the members' comments:
 * the Studio hands it each image it shows and saves what the member writes.
 */
export function customerHtml(
  data: CustomerFileData,
  images: ReadonlyMap<CustomerImage, string>,
  { script, style, scriptHash, styleHash, icon }: CustomerFileViewer,
  live?: CustomerLive,
): string {
  const policy = [
    "default-src 'none'",
    "img-src data:",
    "font-src data:",
    `script-src ${scriptHash}`,
    `style-src ${styleHash}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return `<!doctype html>
<html lang="${escapeHtml(data.locale)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="AntelopeJS DMS Studio">
<link rel="icon" href="${icon}">
<title>${escapeHtml(data.title)} · AntelopeJS DMS Studio</title>
<style>${style}</style>
</head>
<body>
<div id="${FILE_ROOT_ID}"></div>
<script type="application/json" id="${FILE_DATA_ID}">${inlineJson(data)}</script>
${live ? `<script type="application/json" id="${LIVE_DATA_ID}">${inlineJson(live)}</script>\n` : ""}<script>${script}</script>
${imageElements(images)}
</body>
</html>
`;
}
