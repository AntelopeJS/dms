import { expect, it } from "vitest";
import { downloadFilename } from "../layers/dms-ui/app/entries/utils/fileDownload";

it.each([
  [
    `attachment; filename="r?sum?.pdf"; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf`,
    "résumé.pdf",
  ],
  [`attachment; filename="Q1; Q2.csv"`, "Q1; Q2.csv"],
  [
    String.raw`attachment; filename="the \"final\" one.csv"`,
    `the "final" one.csv`,
  ],
  ["attachment; filename=orders.csv; size=12", "orders.csv"],
  ["attachment", "export"],
])(
  "saves a download served with %s under the name it gives (fails when the ASCII fallback wins, or a quoted name is cut)",
  (disposition, name) => {
    expect(downloadFilename({ url: "/api/export" }, disposition)).toBe(name);
  },
);
