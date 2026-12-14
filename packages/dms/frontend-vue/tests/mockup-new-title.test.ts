import { expect, it } from "vitest";
import {
  MAX_PROPOSED_TITLE_LENGTH,
  MAX_PROPOSED_TITLE_WORDS,
  proposeMockupTitle,
} from "../layers/dms-ui/app/entries/mockups/proposeMockupTitle";

it("is empty for a blank description (fails on a title invented from nothing)", () => {
  expect(proposeMockupTitle("")).toBe("");
  expect(proposeMockupTitle("  \n \t\n")).toBe("");
});

it("takes the first line with text, cut at the first sentence end, with its first letter upper-cased (fails on a title taken from a blank first line, from the second sentence, or left in lower case)", () => {
  expect(proposeMockupTitle("\n\n  a back office. With charts\nSecond")).toBe(
    "A back office",
  );
  expect(proposeMockupTitle("Orders; then invoices")).toBe("Orders");
  expect(proposeMockupTitle("Orders: a list")).toBe("Orders");
  expect(proposeMockupTitle("Orders! Now")).toBe("Orders");
  expect(proposeMockupTitle("Which orders? All")).toBe("Which orders");
});

it("ends the title at the first comma, so it is the phrase that names the app (fails on a title ending on a comma or on the first word of the next clause)", () => {
  expect(
    proposeMockupTitle(
      "A back office to follow orders, with a sales chart and a customer page.",
    ),
  ).toBe("A back office to follow orders");
  expect(proposeMockupTitle("Orders, invoices")).toBe("Orders");
});

it("drops a dash the word cap leaves at the end (fails on a title ending on a dash)", () => {
  expect(proposeMockupTitle("Stock app for the shop - with counts")).toBe(
    "Stock app for the shop",
  );
});

it("keeps a dot inside a word, which does not end a sentence (fails on a title cut in the middle of a version number or a file name)", () => {
  expect(proposeMockupTitle("Dashboard v1.2 for the shop")).toBe(
    "Dashboard v1.2 for the shop",
  );
});

it("collapses the whitespace between words (fails on a title with the tabs and double spaces of the description)", () => {
  expect(proposeMockupTitle("  stock \t  counting   app ")).toBe(
    "Stock counting app",
  );
});

it("holds the title to the word cap, then to the character cap at a word boundary (fails on a title with a seventh word, one over the character cap, or a word cut in two)", () => {
  expect(proposeMockupTitle("one two three four five six seven eight")).toBe(
    "One two three four five six",
  );
  const words = Array.from({ length: MAX_PROPOSED_TITLE_WORDS }, () =>
    "x".repeat(15),
  );
  const proposed = proposeMockupTitle(words.join(" "));
  expect(proposed.length).toBeLessThanOrEqual(MAX_PROPOSED_TITLE_LENGTH);
  expect(proposed).toBe(`X${"x".repeat(14)} ${words[1]} ${words[2]}`);
});

it("cuts a single word longer than the character cap (fails on a title longer than the field takes)", () => {
  const proposed = proposeMockupTitle("w".repeat(200));

  expect(proposed).toHaveLength(MAX_PROPOSED_TITLE_LENGTH);
});
