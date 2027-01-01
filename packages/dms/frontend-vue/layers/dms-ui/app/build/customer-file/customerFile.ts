import type { WorldPoint } from "../../components/flow-canvas/canvasCamera";
import type { OverviewFrame } from "../utils/mockupOverview";
import type { MockupReplyOutcome } from "../utils/mockupAnnotations";
import type { OverviewArrow } from "../utils/mockupOverviewArrows";
import type { CustomerTexts } from "./customerTexts";

/** The key an image of the file is kept under: its data URL sits in an element of its own, read only once the image is shown. */
export type CustomerImage = string;

/** The picture of a page, as two images of the file. */
export interface CustomerPicture {
  /** Small, for the diagram and the flows. */
  thumbnail: CustomerImage;
  /** At the page's own size. */
  full: CustomerImage;
  /** The height of the page, drawn at the desktop width. */
  height: number;
}

export interface CustomerPage {
  id: string;
  title: string;
  /** The title of the section of the menu it is in, when the mockup has sections. */
  section?: string;
  /** The id of the space it is in, when the file has spaces. */
  space?: string;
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

/** A step of a flow: the picture it shows, by the id of its page or of its page's state, and what the person does there. */
export interface CustomerFlowStep {
  page: string;
  text: string;
}

/** What one role does, step by step, over the pages of the file. */
export interface CustomerFlow {
  id: string;
  role: string;
  chapter: string;
  title: string;
  /** What the flow is for, absent from a file written before flows carried it. */
  description?: string;
  rules?: string[];
  steps: CustomerFlowStep[];
  /** The steps taken instead when something happens after the main step `after`, counted from 1. */
  branches?: { after: number; when: string; steps: CustomerFlowStep[] }[];
  /** The ids of the spaces it shows in, when the file has spaces. */
  spaces?: string[];
}

/** A space of the file: its pages laid out on a diagram of their own. */
export interface CustomerSpace {
  id: string;
  title: string;
  diagram: CustomerDiagram;
}

/** A question for the customer: open to answer, or answered, with their last answer. Never a draft. */
export interface CustomerQuestion {
  /** The id an answer brings back, never the number alone. */
  id: number;
  /** The number the customer reads it by. */
  number: string;
  text: string;
  detail?: string;
  /** Who must answer it. */
  addressee?: string;
  /** The page or the flow of the file it is about. */
  link?: { page: string } | { flow: string };
  /** `to_process` once an answer came that the mockup does not follow yet. */
  status: "open" | "to_process" | "answered";
  /** The customer's last answer, on a question answered or to process. */
  answer?: string;
}

/** A version sent to the customer before this file: its number, when it was last sent, and the picture of each page it was sent with. */
export interface CustomerVersion {
  number: number;
  sentOn: string;
  /** By the id of a page or of a page's state. */
  pictures: Record<string, CustomerPicture>;
  /** On the staging, whether the Studio drew it: the file then reads its own pages, diagram and flows once it is picked ({@link CustomerVersionView}), and has no picture of it otherwise. */
  drawn?: boolean;
}

/** What an older version shows on the staging, from its own view: its title, pages, diagram, spaces and flows as they were. */
export type CustomerVersionView = Pick<
  CustomerFileData,
  "title" | "pages" | "diagram" | "spaces" | "flows"
>;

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
  /** The number of the version it was written on, when the history knew it. */
  version?: number;
  /** On the staging Studio, `open` while a member wrote on it after the team read it, whatever the team's last reply did. */
  status?: "open" | "resolved";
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
  /** The number of the version the file shows, when the history knew it. */
  version?: number;
  /** The one space the file was exported for. */
  space?: { id: string; title: string };
  pages: CustomerPage[];
  /** Every page of the file the All pages tab lists, laid out. */
  diagram: CustomerDiagram;
  /** Each space of the file with the diagram of its pages; none when the file has one space or none. */
  spaces: CustomerSpace[];
  flows: CustomerFlow[];
  questions: CustomerQuestion[];
  /** The versions sent before this file, newest first. */
  versions: CustomerVersion[];
  /** The customer's earlier comments the team replied to. */
  conversations: CustomerConversation[];
  texts: CustomerTexts;
}

/** The prefix of the id of the element that holds an image of the file, before its key. */
export const IMAGE_ID_PREFIX = "customer-file-image-";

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
