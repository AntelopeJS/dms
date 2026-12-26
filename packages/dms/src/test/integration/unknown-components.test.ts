import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import { captureErrors } from "../helpers/logging";

const REPORTS = "/api/unknown-components";
const PAGE = "data-tools-test-sales";
const PAGE_MODULE = "sales-host";
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_TOO_MANY_REQUESTS = 429;
const REPORTS_PER_MINUTE = 30;
const KILOBYTE = 1024;

interface Reports {
  statuses: number[];
  logged: string[];
}

async function reportAll(
  client: AxiosInstance,
  bodies: object[],
): Promise<Reports> {
  const errors = captureErrors();
  try {
    const statuses: number[] = [];
    for (const body of bodies) {
      statuses.push((await client.post(REPORTS, body)).status);
    }
    return { statuses, logged: errors.messages };
  } finally {
    errors.restore();
  }
}

const member = async () => authorizedClient((await registerUser()).accessToken);

describe("[integration] unknown component reports", () => {
  beforeEach(resetDatabase);

  it("logs one line naming the component, the page and its module for ten views by two users (fails when a report is logged per view or per user)", async () => {
    const views = Array.from({ length: 5 }, () => ({
      page: PAGE,
      component: "AcmeSalesMap",
    }));

    const first = await reportAll(await member(), views);
    const second = await reportAll(await member(), views);

    expect([...first.statuses, ...second.statuses]).to.deep.equal(
      Array.from({ length: 10 }, () => HTTP_NO_CONTENT),
    );
    expect(second.logged).to.deep.equal([]);
    expect(first.logged).to.have.length(1);
    expect(first.logged[0])
      .to.contain('"AcmeSalesMap"')
      .and.to.contain(`"${PAGE}"`)
      .and.to.contain(`"${PAGE_MODULE}"`);
  });

  it("logs the same component again for another page (fails when names are told apart by component alone)", async () => {
    const { logged } = await reportAll(await member(), [
      { page: PAGE, component: "AcmeShared" },
      { page: "data-tools-test-ledger", component: "AcmeShared" },
    ]);

    expect(logged).to.have.length(2);
  });

  it("refuses a caller with no session, whatever the size of its body, and logs nothing (fails when the route is public or reads the body first)", async () => {
    const { statuses, logged } = await reportAll(createClient(), [
      { page: PAGE, component: "AcmeAnonymous" },
      { page: PAGE, component: "x".repeat(64 * KILOBYTE) },
    ]);

    expect(statuses).to.deep.equal([HTTP_UNAUTHORIZED, HTTP_UNAUTHORIZED]);
    expect(logged).to.deep.equal([]);
  });

  it("refuses a body over 2 KB, a name over 200 characters and a body of another shape (fails when a report's size is unbounded)", async () => {
    const { statuses, logged } = await reportAll(await member(), [
      { page: PAGE, component: "x".repeat(2 * KILOBYTE) },
      { page: PAGE, component: "x".repeat(201) },
      { page: PAGE, component: { name: "AcmeObject" } },
    ]);

    expect(statuses).to.deep.equal([
      HTTP_PAYLOAD_TOO_LARGE,
      HTTP_BAD_REQUEST,
      HTTP_BAD_REQUEST,
    ]);
    expect(logged).to.deep.equal([]);
  });

  it("refuses one user's burst past 30 reports a minute and still takes another user's (fails when reports are unlimited or share one budget)", async () => {
    const names = Array.from(
      { length: REPORTS_PER_MINUTE + 2 },
      (_, index) => ({
        page: PAGE,
        component: `AcmeBurst${index}`,
      }),
    );

    const burst = await reportAll(await member(), names);
    const other = await reportAll(await member(), [
      { page: PAGE, component: "AcmeAfterBurst" },
    ]);

    expect(burst.statuses.slice(REPORTS_PER_MINUTE)).to.deep.equal([
      HTTP_TOO_MANY_REQUESTS,
      HTTP_TOO_MANY_REQUESTS,
    ]);
    expect(burst.logged).to.have.length(REPORTS_PER_MINUTE);
    expect(other.statuses).to.deep.equal([HTTP_NO_CONTENT]);
  });

  it("writes a name holding line breaks, terminal codes and invisible characters on one line (fails when a report can forge a log line)", async () => {
    const breaks = ["\n", "\r\n", "\u0085", "\u2028", "\u2029", "\u001b[2K"];
    const forged = '[ERROR] "forged';

    const { logged } = await reportAll(await member(), [
      { page: PAGE, component: `Acme${breaks.join(forged)}\u202e` },
    ]);

    expect(logged).to.have.length(1);
    expect(logged[0]).to.match(/^[\P{C}]+$/u);
    expect(logged[0]).to.not.match(/[\p{Zl}\p{Zp}]/u);
    expect(logged[0]).to.contain('Acme\\n[ERROR] \\"forged');
  });

  it("logs nothing about a page nobody registered (fails when the page named by the browser is trusted)", async () => {
    const { statuses, logged } = await reportAll(await member(), [
      { page: "no-such-page\n[ERROR] forged", component: "AcmeLost" },
    ]);

    expect(statuses).to.deep.equal([HTTP_NO_CONTENT]);
    expect(logged).to.deep.equal([]);
  });
});
