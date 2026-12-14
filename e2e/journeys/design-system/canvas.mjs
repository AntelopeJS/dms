const SELECT_TIMEOUT_MS = 30_000;

/**
 * Selects what `selector` names on the Design system canvas wherever the camera is. A click on the canvas leaves the
 * camera where it is, and the canvas opens on everything at once, too small to read, so the selection is made as a
 * reload of the page makes it: the URL's `?component=` names the card, and the variant of a cell, and the canvas
 * selects it and eases the camera onto it. Answers once the element lies inside the window.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} selector
 */
export async function selectOnCanvas(page, selector) {
  const key = await page.locator(selector).first().evaluate(
    (element) => {
      const id = element.closest("[data-dms-component-card]")?.getAttribute("data-dms-component-card") ?? "";
      const cell = element.closest("[data-dms-workshop-sample], [data-dms-design-variant]");
      const variant = (cell?.getAttribute("data-dms-workshop-sample") ?? cell?.getAttribute("data-dms-design-variant") ?? "").split(":").slice(0, 2).join(":");
      if (id.startsWith("composition:")) return `compositions/${id.slice("composition:".length)}`;
      return variant === "" ? id : `${id}/${variant}`;
    },
    undefined,
    { timeout: SELECT_TIMEOUT_MS },
  );
  const url = new URL(page.url());
  url.searchParams.set("mode", "design");
  url.searchParams.set("component", key);
  await page.goto(url.toString());
  await page.waitForSelector(selector, { timeout: SELECT_TIMEOUT_MS });
  await page.waitForFunction(
    (target) => {
      const box = document.querySelector(target)?.getBoundingClientRect();
      return !!box && box.width > 0 && box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
    },
    selector,
    { timeout: SELECT_TIMEOUT_MS },
  );
}
