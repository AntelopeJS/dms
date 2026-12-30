// @vitest-environment jsdom
import { describeCanvases } from "./helpers/canvas-input";
import {
  mountDesignCanvas,
  mountOverviewCanvas,
  mountPageCanvas,
} from "./helpers/canvas-input-engines";

describeCanvases([
  { name: "the mockup Overview", mount: mountOverviewCanvas },
  { name: "the single page of the mockup", mount: mountPageCanvas },
  { name: "the Design system canvas", mount: mountDesignCanvas },
]);
