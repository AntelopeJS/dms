import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compile } from "tailwindcss";

const PRINT_SHEET = resolve(
  import.meta.dirname,
  "../../layers/dms-ui/app/build/components/calendar/calendarPrint.css",
);

/** The calendar's print sheet as screen rules, the only ones jsdom applies. */
export async function printSheetOnScreen(): Promise<string> {
  const compiled = await compile(readFileSync(PRINT_SHEET, "utf8"));
  return compiled.build([]).replace("@media print", "@media screen");
}
