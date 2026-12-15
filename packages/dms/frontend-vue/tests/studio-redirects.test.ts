import { beforeAll, describe, expect, it } from "vitest";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import { studioLocation } from "../server/studio-redirects";

const locationOf = (path: string) =>
  studioLocation(new URL(path, "http://dashboard.local"));

describe("the old Studio URLs' new places", () => {
  it("moves /mockups to /studio, query as written (fails on a list that loses a key, one the redirect re-encodes, or one that still answers /mockups)", () => {
    expect(locationOf("/mockups")).toBe("/studio");
    expect(locationOf("/mockups?q")).toBe("/studio?q");
    expect(locationOf("/mockups?q=a%20b&page=2")).toBe(
      "/studio?q=a%20b&page=2",
    );
  });

  it("opens /mockups?new=1 on /studio/new with only the title and the description (fails on a link that stays on the list, a table page, sort or search carried to the new page, or a prefill that is dropped)", () => {
    expect(
      locationOf(
        "/mockups?new=1&title=Order%20desk&description=A%20back%20office&page=2&x=1&q=bike",
      ),
    ).toBe("/studio/new?title=Order%20desk&description=A%20back%20office");
    expect(locationOf("/mockups?new=1&title=T&description=D&x=1")).toBe(
      "/studio/new?title=T&description=D",
    );
  });

  it("leaves /studio/new with no query when the link carries neither prefill (fails on a redirect that invents a title or keeps new=1)", () => {
    expect(locationOf("/mockups?new=1")).toBe("/studio/new");
    expect(locationOf("/mockups?new=1&page=2")).toBe("/studio/new");
  });

  it("keeps the list for another value of new, or without it (fails on a list that leaves for the new page on any query)", () => {
    expect(locationOf("/mockups?new=0")).toBe("/studio?new=0");
    expect(locationOf("/mockups?new=")).toBe("/studio?new=");
    expect(locationOf("/mockups?title=T")).toBe("/studio?title=T");
  });

  it("moves /mockups/new to /studio/new, query as written (fails on a prefill dropped or a page that stays under /mockups)", () => {
    expect(locationOf("/mockups/new")).toBe("/studio/new");
    expect(locationOf("/mockups/new?q")).toBe("/studio/new?q");
    expect(locationOf("/mockups/new?title=Front%20desk&description=D")).toBe(
      "/studio/new?title=Front%20desk&description=D",
    );
  });

  it("moves /mockup?name=x to /studio/x, every other key kept in order (fails on a name left in the query, a key dropped or reordered, or a name that is not encoded)", () => {
    expect(locationOf("/mockup?name=x&q")).toBe("/studio/x?q");
    expect(locationOf("/mockup?page=orders&name=demo&width=mobile")).toBe(
      "/studio/demo?page=orders&width=mobile",
    );
    expect(locationOf("/mockup?name=demo")).toBe("/studio/demo");
    expect(locationOf("/mockup?name=a%20b%2Fc")).toBe("/studio/a%20b%2Fc");
  });

  it("sends /mockup without a name to the list, query kept (fails on a viewer URL that names no mockup and lands on /studio/undefined)", () => {
    expect(locationOf("/mockup")).toBe("/studio");
    expect(locationOf("/mockup?q")).toBe("/studio?q");
    expect(locationOf("/mockup?name=&page=orders")).toBe("/studio?page=orders");
  });

  it("answers no other path, whatever it is called (fails on a lookup that reads the prototype)", () => {
    for (const path of [
      "/studio",
      "/mockups/x",
      "/constructor",
      "/__proto__",
    ]) {
      expect(locationOf(path)).toBeUndefined();
    }
  });
});

describe("the dashboard's answer to an old Studio URL, in development", () => {
  beforeAll(() => {
    process.env.DMS_DEV = "true";
  });
  const fixture = createServerRoutesFixture();

  it("redirects for good, 308, to the new place (fails on a 302 or 301, which a browser follows with another method or caches wrongly, or on a route the dashboard does not declare)", async () => {
    for (const [old, now] of [
      ["/mockups", "/studio"],
      ["/mockups/new?title=T", "/studio/new?title=T"],
      ["/mockup?name=x&q", "/studio/x?q"],
    ] as const) {
      const answer = await fixture.askDms(old, { method: "GET" });
      expect(answer.status).toBe(308);
      expect(answer.location).toBe(now);
    }
  });

  it("follows a HEAD request like a GET (fails on a route declared for GET alone)", async () => {
    const answer = await fixture.askDms("/mockups", { method: "HEAD" });
    expect(answer.status).toBe(308);
    expect(answer.location).toBe("/studio");
  });
});

describe("the dashboard's answer to an old Studio URL, outside development", () => {
  beforeAll(() => {
    delete process.env.DMS_DEV;
  });
  const fixture = createServerRoutesFixture();

  it("leaves the old paths to the app's own pages, since only development serves the Studio (fails on a 308 a browser keeps to a /studio that answers 404 there)", async () => {
    for (const old of ["/mockups", "/mockups/new", "/mockup?name=x"]) {
      const answer = await fixture.askDms(old, { method: "GET" });
      expect(answer.status).not.toBe(308);
      expect(answer.location).toBeNull();
    }
  });
});
