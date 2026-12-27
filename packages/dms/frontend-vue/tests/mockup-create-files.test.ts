// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it } from "vitest";
import { MAX_REFERENCE_BYTES } from "../layers/dms-ui/app/entries/mockups/references";
import { click, mountNewPage } from "./helpers/mockup-cards-runtime";

const MIB = 1024 * 1024;

/** A file of the given name that reports `size` bytes, without allocating them. */
function fileOf(name: string, size = 1): File {
  const file = new File([], name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function openForm(): Promise<HTMLElement> {
  return mountNewPage();
}

function pick(root: HTMLElement, files: File[]): void {
  const input = root.querySelector(
    "[data-dms-mockup-new-dropzone] input[type=file]",
  );
  if (!(input instanceof HTMLInputElement)) throw new Error("no input");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
}

async function drop(root: HTMLElement, files: File[]): Promise<Event> {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files } });
  root.querySelector("[data-dms-mockup-new-dropzone]")?.dispatchEvent(event);
  await nextTick();
  return event;
}

const listed = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-dms-mockup-new-file]")].map((item) =>
    [...item.querySelectorAll("span")]
      .map((part) => part.textContent?.trim())
      .join(" "),
  );

it("lists what is picked with its size, says why a refused file was not added, and lets each file be removed (fails on a refused file that is listed anyway, a refusal with no message, or a remove button that drops another file)", async () => {
  const root = await openForm();

  pick(root, [
    fileOf("a.png", 2048),
    fileOf("huge.png", MAX_REFERENCE_BYTES + 1),
    fileOf("b.pdf", 3 * MIB),
  ]);
  await nextTick();

  expect(listed(root)).toEqual(["a.png 2 KB", "b.pdf 3.0 MB"]);
  expect(
    root.querySelector("[data-dms-mockup-new-files-problems]")?.textContent,
  ).toContain("huge.png was not added: it is over 25 MB.");

  const removes = root.querySelectorAll("[data-dms-mockup-new-file-remove]");
  expect(removes[0]?.getAttribute("aria-label")).toBe("Remove a.png");
  await click(removes[0] ?? root);
  expect(listed(root)).toEqual(["b.pdf 3.0 MB"]);
  expect(root.querySelector("[data-dms-mockup-new-files-problems]")).toBeNull();
});

it("takes files dropped on the zone as it takes picked ones, and labels the zone for a screen reader (fails on a drop that does nothing, a zone with no accessible name, or a drop zone with no file picker)", async () => {
  const root = await openForm();
  const zone = root.querySelector("[data-dms-mockup-new-dropzone]");
  if (!(zone instanceof HTMLElement)) throw new Error("no drop zone");

  const dropped = await drop(root, [fileOf("dropped.md")]);

  expect(listed(root)).toEqual(["dropped.md 1 KB"]);
  expect(dropped.defaultPrevented).toBe(true);
  const label = root.querySelector(`#${zone.getAttribute("aria-labelledby")}`);
  expect(label?.textContent?.trim()).toBe("Attach files or images");
  expect(zone.getAttribute("aria-describedby")).not.toBeNull();
  expect(zone.querySelector("input[type=file]")).not.toBeNull();
});

it("says why each file of a drop was not added, for that drop alone (fails on a file of another type dropped without a word, or a message left from the drop before)", async () => {
  const root = await openForm();
  const problems = () =>
    [...root.querySelectorAll("[data-dms-mockup-new-files-problems] > *")].map(
      (line) => line.textContent?.trim().split(" was ")[0],
    );

  await drop(root, [
    fileOf("home.psd"),
    fileOf("a.png"),
    fileOf("huge.png", MAX_REFERENCE_BYTES + 1),
  ]);
  expect(listed(root)).toEqual(["a.png 1 KB"]);
  expect(problems()).toEqual(["huge.png", "home.psd"]);

  await drop(root, [fileOf("logo.ai")]);
  expect(problems()).toEqual(["logo.ai"]);
});
