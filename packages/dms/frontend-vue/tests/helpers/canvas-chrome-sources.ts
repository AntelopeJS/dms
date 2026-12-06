import { readFileSync } from "node:fs";

function flowCanvasFile(name: string): string {
  return readFileSync(
    new URL(
      `../../layers/dms-ui/app/components/flow-canvas/${name}`,
      import.meta.url,
    ),
    "utf8",
  );
}

/** The stylesheet that keeps the chrome of a canvas clear of its toolbar. */
export const CHROME_CSS = flowCanvasFile("canvasChrome.css");

/** The source of the shared toolbar, whose own style block narrows it. */
export const TOOLBAR_SFC = flowCanvasFile("CanvasToolbar.vue");
