import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { PreviewRect } from "../utils/blockPreviewMessages";
import type { OverviewFrame } from "../utils/mockupOverview";
import type { OverviewArrow } from "../utils/mockupOverviewArrows";
import type { OverviewGrouping } from "../utils/mockupOverviewGrouping";
import type { CustomerTexts } from "./customerTexts";

/** The picture of a page, as data URLs. */
export interface CustomerPicture {
  /** Small, for the diagram. */
  thumbnail: string;
  /** At the page's own size. */
  full: string;
  /** The height of the page, drawn at the desktop width. */
  height: number;
}

export interface CustomerPage {
  id: string;
  title: string;
  /** The title of the section of the menu it is in, when the mockup has sections. */
  section?: string;
  /** None for a page the export could not draw. */
  picture?: CustomerPicture;
}

/** An arrow of the diagram, without the ids of the design it was routed for. */
export type CustomerArrow = Pick<
  OverviewArrow,
  "from" | "to" | "kind" | "isTwoWay"
> & {
  points: WorldPoint[];
  label?: { text: string; at: WorldPoint };
};

/** The title of a section on the diagram, over its first row of pages. */
export interface CustomerSection {
  text: string;
  x: number;
  y: number;
  width: number;
  zone?: PreviewRect;
}

/** Where everything of the diagram sits, for one grouping. */
export interface CustomerDiagram {
  frames: OverviewFrame[];
  sections: CustomerSection[];
  arrows: CustomerArrow[];
}

/** Everything the exported file holds: what its pictures show, where they sit, and its words. Nothing else of the mockup goes in it. */
export interface CustomerFileData {
  /** Names this export: the browser keeps its comments under it. */
  id: string;
  /** The mockup's name, which its comments carry back to the Studio. */
  mockup: string;
  title: string;
  /** The language of the texts, such as `fr`. */
  locale: string;
  /** Who the comments are sent to. */
  replyTo: string;
  exportedOn: string;
  pages: CustomerPage[];
  diagrams: Record<OverviewGrouping, CustomerDiagram>;
  texts: CustomerTexts;
}

/** The id of the element of the document that holds its {@link CustomerFileData}. */
export const FILE_DATA_ID = "customer-file-data";

/** The id of the element the file is drawn in. */
export const FILE_ROOT_ID = "customer-file";

/** `text` with each `{name}` of `values` filled in. */
export function fillText(
  text: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return text.replaceAll(/\{(\w+)\}/g, (slot, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : slot,
  );
}
