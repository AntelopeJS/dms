import { GetModel } from "@antelopejs/interface-database-decorators";
import { ObservedNoteModel } from "./observed-notes-table";

const HOP_MS = 20;

/** Renames a note after two timer hops, as a module service deep below its route does. */
export async function renameNoteAfterHops(
  id: string,
  title: string,
): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, HOP_MS));
  await new Promise((resolve) => setImmediate(resolve));
  await GetModel(ObservedNoteModel).update(id, { title });
}
