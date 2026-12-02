import type {
  DesignUpdate,
  PageDraft,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";

const AnyDesignUpdate = z.custom<DesignUpdate>();
const AnyPageDraft = z.custom<PageDraft["page"]>();

/** Whatever a caller sends over HTTP: what the schema parses. */
export type Sent = Parameters<(typeof AnyDesignUpdate)["parse"]>[0];

/** What an HTTP caller may send in place of a design update: any value, which the operation must refuse. */
export function offContractDesignUpdate(sent: Sent): DesignUpdate {
  return AnyDesignUpdate.parse(sent);
}

/** A page setting set to `null`, which the contract does not allow and SetPageBlocks must clear. */
export function offContractPage(sent: Sent): PageDraft["page"] {
  return AnyPageDraft.parse(sent);
}
