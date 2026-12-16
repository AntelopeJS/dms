/**
 * The Mockups list rendered by the server, on a hard load of `/studio`: it
 * has no `document`, so the cards render before they know the dashboard's
 * scheme, and redraw nothing.
 *
 * @packageDocumentation
 */
import { expect, it } from "vitest";
import {
  authFetch,
  built,
  CAPTURED,
  currentImage,
  renderCardsOnServer,
} from "./helpers/mockup-cards-runtime";

it("renders the cards on the server, where there is no document, and asks nothing of the backend (fails when the list reads the dashboard's scheme from <html> before it is mounted)", async () => {
  const html = await renderCardsOnServer([
    { ...built, captures: { light: currentImage() } },
  ]);

  expect(html).toContain("data-dms-mockup-card");
  expect(html).toContain(encodeURIComponent(CAPTURED));
  expect(authFetch).not.toHaveBeenCalled();
});
