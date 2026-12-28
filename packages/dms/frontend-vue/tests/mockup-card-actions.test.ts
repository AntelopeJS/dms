// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it, vi } from "vitest";
import {
  addToast,
  authFetch,
  built,
  card,
  click,
  confirm,
  draft,
  en,
  menuItem,
  mountCards,
  navigateTo,
  presentError,
  refresh,
} from "./helpers/mockup-cards-runtime";

async function typeTitle(root: HTMLElement, value: string): Promise<void> {
  const input = root.querySelector("[data-dms-mockup-rename-title]");
  if (!(input instanceof HTMLInputElement)) throw new Error("no title input");
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await nextTick();
}

it("gives each card a labelled menu that opens its viewer, renames, copies and deletes it (fails on a menu lacking an action, a button not labelled with its card, or another mockup's viewer opening)", async () => {
  const root = await mountCards([built, draft]);
  const own = card(root, "bike-rental");

  expect(
    [...own.querySelectorAll("[data-menu-item]")].map((item) =>
      item.getAttribute("data-menu-item"),
    ),
  ).toEqual(["Open", "Rename", "Duplicate", "Delete"]);
  expect(
    own.querySelector("[data-dms-mockup-menu]")?.getAttribute("aria-label"),
  ).toBe("Actions for Bike rental");

  await click(menuItem(own, "Open"));
  expect(navigateTo).toHaveBeenCalledWith("/studio/bike-rental");
});

it("deletes a mockup only once the user confirmed, then reads the list again (fails on deleting without asking or after a refusal, deleting another mockup than the card's, or leaving the card on screen)", async () => {
  const root = await mountCards([built, draft]);
  confirm.mockResolvedValueOnce(false);

  await click(menuItem(card(root, "bike-rental"), "Delete"));
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
  expect(authFetch).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();

  authFetch.mockResolvedValue({});
  await click(menuItem(card(root, "stations-map"), "Delete"));
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

  expect(confirm.mock.calls[1]?.[0]).toMatchObject({
    title: "Delete stations-map?",
    color: "error",
    initialFocus: "cancel",
  });
  expect(authFetch).toHaveBeenCalledTimes(1);
  expect(authFetch).toHaveBeenCalledWith("/api/mockup/stations-map", {
    method: "DELETE",
  });
});

it("duplicates a mockup and says which name the copy got (fails on copying another mockup, naming the copy itself instead of the server picking a free name, or neither telling the user nor refreshing)", async () => {
  const root = await mountCards([built, draft]);
  authFetch.mockResolvedValue({ name: "bike-rental-copy" });

  await click(menuItem(card(root, "bike-rental"), "Duplicate"));
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

  expect(authFetch).toHaveBeenCalledWith("/api/mockup/bike-rental/duplicate", {
    method: "POST",
    body: {},
  });
  expect(addToast).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Copied as bike-rental-copy" }),
  );
});

it("renames through a form that sends only what changed and refuses a name the API would (fails on renaming the wrong mockup, sending a refused name or an unchanged field, or submitting an unchanged form)", async () => {
  const root = await mountCards([built, draft]);
  await click(menuItem(card(root, "bike-rental"), "Rename"));
  const save = () => root.querySelector("[data-dms-mockup-rename-save]");
  const type = async (selector: string, value: string) => {
    const input = root.querySelector(selector);
    if (!(input instanceof HTMLInputElement)) throw new Error(selector);
    input.value = value;
    input.dispatchEvent(new Event("input"));
    await nextTick();
  };

  expect(save()?.hasAttribute("disabled")).toBe(true);
  expect(
    root
      .querySelector("[data-dms-mockup-rename-title]")
      ?.getAttribute("maxlength"),
  ).toBe("120");

  await type("[data-dms-mockup-rename-name]", "Not A Slug");
  expect(save()?.hasAttribute("disabled")).toBe(true);
  expect(root.querySelector("[data-modal]")?.textContent).toContain("reserved");
  await type("[data-dms-mockup-rename-name]", "example");
  expect(save()?.hasAttribute("disabled")).toBe(true);
  await type("[data-dms-mockup-rename-name]", "new");
  expect(save()?.hasAttribute("disabled")).toBe(true);

  await type("[data-dms-mockup-rename-name]", "bike-hire");
  expect(save()?.hasAttribute("disabled")).toBe(false);

  authFetch.mockResolvedValue({ name: "bike-hire" });
  root
    .querySelector("[data-dms-mockup-rename-form]")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

  expect(authFetch).toHaveBeenCalledWith("/api/mockup/bike-rental", {
    method: "PATCH",
    body: { name: "bike-hire" },
  });
  expect(root.querySelector("[data-modal]")).toBeNull();
});

it("leaves the form opened since on another mockup alone when a slow rename ends (fails when it closes under what is being typed)", async () => {
  const root = await mountCards([built, draft]);
  let answer: (value: { name: string }) => void = () => undefined;
  authFetch.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await click(menuItem(card(root, "bike-rental"), "Rename"));
  await typeTitle(root, "Bike hire");
  root
    .querySelector("[data-dms-mockup-rename-form]")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await nextTick();
  const cancel = [...root.querySelectorAll("[data-modal] button")].find(
    (button) => button.textContent?.trim() === "Cancel",
  );
  await click(cancel ?? root);
  await click(menuItem(card(root, "stations-map"), "Rename"));
  await typeTitle(root, "Stations");

  answer({ name: "bike-rental" });
  await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  await nextTick();

  const title = root.querySelector("[data-dms-mockup-rename-title]");
  expect(title instanceof HTMLInputElement && title.value).toBe("Stations");
});

it("keeps the rename form open and reports the failure when the API refuses (fails on closing the form or reading the list again after a refused rename)", async () => {
  const root = await mountCards([built]);
  await click(menuItem(card(root, "bike-rental"), "Rename"));
  const title = root.querySelector("[data-dms-mockup-rename-title]");
  if (!(title instanceof HTMLInputElement)) throw new Error("no title input");
  title.value = "Bike hire";
  title.dispatchEvent(new Event("input"));
  authFetch.mockRejectedValue(new Error("conflict"));

  root
    .querySelector("[data-dms-mockup-rename-form]")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await vi.waitFor(() => expect(presentError).toHaveBeenCalled());

  expect(authFetch.mock.calls[0]?.[1]?.body).toEqual({ title: "Bike hire" });
  expect(refresh).not.toHaveBeenCalled();
  expect(root.querySelector("[data-modal]")).not.toBeNull();
});

it("opens the New mockup page from the first card without dispatching any request to the assistant (fails on a first card that is not the New mockup one, a form opened in place, or a dms:assistant-prompt event sent before anything is submitted)", async () => {
  const root = await mountCards([built]);
  const details: unknown[] = [];
  const listen = (event: Event) => {
    if (event instanceof CustomEvent) details.push(event.detail);
  };
  window.addEventListener("dms:assistant-prompt", listen);

  const first = root.querySelector("[data-dms-mockup-cards] > li");
  expect(first?.querySelector("[data-dms-mockup-new]")).not.toBeNull();
  await click(first?.querySelector("[data-dms-mockup-new]") ?? root);
  window.removeEventListener("dms:assistant-prompt", listen);

  expect(details).toEqual([]);
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/studio/new");
  expect(root.querySelector("[data-modal]")).toBeNull();
  expect(root.querySelector("[data-dms-mockup-prompt]")).toBeNull();
});

it("offers New mockup under the empty state too, and it goes to the page (fails on an empty project left with the explanation alone, so the one next step is not on screen)", async () => {
  const root = await mountCards([]);

  expect(root.textContent).toContain(en.dms.table.empty_title);
  const button = root.querySelector("[data-dms-mockup-new]");
  expect(button?.textContent?.trim()).toBe("New mockup");

  await click(button ?? root);
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/studio/new");
});

it("spins the sync button of the mockup being synced alone, and has every other one wait (fails when a copy of the mockup, whose page has the same id, spins too)", async () => {
  const relatedPages = [
    {
      id: "bikes",
      title: "Bikes",
      built: {
        kind: "copy",
        ref: "/bikes",
        builtChanged: true,
        editedLocally: false,
        localBlocks: [],
      },
    },
  ];
  const root = await mountCards([
    { ...built, name: "original", relatedPages },
    { ...built, name: "copy", relatedPages },
  ]);
  const answer = Promise.withResolvers<boolean>();
  confirm.mockReturnValueOnce(answer.promise);
  const buttonOf = (name: string) =>
    card(root, name).querySelector("[data-dms-mockup-resync]");

  buttonOf("original")?.dispatchEvent(new MouseEvent("click"));
  await nextTick();

  expect(
    ["original", "copy"].map((name) => [
      buttonOf(name)?.getAttribute("loading"),
      buttonOf(name)?.hasAttribute("disabled"),
    ]),
  ).toEqual([
    ["true", true],
    ["false", true],
  ]);
  answer.resolve(false);
});
