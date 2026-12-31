import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { OverviewFrame } from "../utils/mockupOverview";
import type { MockupReplyOutcome } from "../utils/mockupAnnotations";
import type { OverviewArrow } from "../utils/mockupOverviewArrows";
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
  /** On a state, the title of the page it is a state of. */
  stateOf?: string;
  /** The states of the page, each drawn as a page of its own, under the page's id and the state's name. */
  states?: CustomerPage[];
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
}

/** Where everything of the diagram sits. */
export interface CustomerDiagram {
  frames: OverviewFrame[];
  sections: CustomerSection[];
  arrows: CustomerArrow[];
}

/** One message of a conversation the customer reads: theirs, or a reply of the team with what it did with the comment. */
export interface CustomerMessage {
  from: "customer" | "team";
  text: string;
  outcome?: MockupReplyOutcome;
}

/** A comment the customer sent before, with the replies of the team sent so far and their answers. */
export interface CustomerConversation {
  /** The id the file that took the comment gave it, which an answer names. */
  id: string;
  /** The id of the page it is on, of its state when it was written on one; absent when its block or page was removed since. */
  page?: string;
  /** Their comment first. */
  messages: CustomerMessage[];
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
  diagram: CustomerDiagram;
  /** The customer's earlier comments the team replied to. */
  conversations: CustomerConversation[];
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
