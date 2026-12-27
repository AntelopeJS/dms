import { setTimeout as delay } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { resolveOAuthUser } from "../../../routes/oauth";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, lastRenderedEmail } from "../../helpers/emails";
import { seedUserInvite } from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";

const HTTP_OK = 200;
const BOTH = 2;
const MEETING_MS = 500;
const EMAIL = "newcomer@test.local";
const SECURITY = pageRoutePath("/settings/user/security");
const CodeProps = z.object({ newEmail: z.literal(EMAIL), code: z.string() });

async function accountsAtAddress(): Promise<number> {
  const users = await GetModel(UserModel).getAll();
  return users.filter(({ email }) => email === EMAIL).length;
}

async function invitation(): Promise<string> {
  return (await seedUserInvite({ email: EMAIL })).token;
}

/** Lets two lookups of an address answer together, unless the second waits for the first one's write. */
function meetAtAddressLookup(): () => void {
  const original = Object.getOwnPropertyDescriptor(
    UserModel.prototype,
    "getByEmail",
  );
  if (!original) throw new Error("UserModel has no getByEmail method");
  const met = Promise.withResolvers<void>();
  let arrived = 0;
  UserModel.prototype.getByEmail = async function (
    this: UserModel,
    address: string,
  ) {
    const found = (await this.getAll()).find(({ email }) => email === address);
    arrived += 1;
    if (arrived === BOTH) met.resolve();
    await Promise.race([met.promise, delay(MEETING_MS)]);
    return found;
  };
  return () => {
    Object.defineProperty(UserModel.prototype, "getByEmail", original);
  };
}

const signUp = (token: string) =>
  createClient().post("/api/auth/signup", {
    name: "Newcomer",
    email: EMAIL,
    password: "Newcomer42!",
    token,
  });

const signInWith = (provider: string) =>
  resolveOAuthUser(GetModel(UserModel), {
    provider,
    identity: {
      providerAccountId: `${provider}-newcomer`,
      email: EMAIL,
      isEmailVerified: true,
      name: "Newcomer",
    },
    policy: { allowAccountCreation: true, linkByVerifiedEmail: true },
    hasValidInvitation: false,
  });

describe("[integration] two sign-ups at once with one address", () => {
  captureEmailsInSuite();
  let separate: (() => void) | undefined;

  beforeEach(resetDatabase);
  afterEach(() => {
    separate?.();
    separate = undefined;
  });

  it("makes one account of an invitation opened twice (fails when both find the address free)", async () => {
    await registerUser({ owner: true });
    const token = await invitation();
    separate = meetAtAddressLookup();

    const answers = await Promise.all([signUp(token), signUp(token)]);

    expect(answers.map(({ status }) => status)).to.include(HTTP_OK);
    expect(await accountsAtAddress()).to.equal(1);
  });

  it("signs two providers in to one account (fails when each creates its own)", async () => {
    await registerUser({ owner: true });
    separate = meetAtAddressLookup();

    const [first, second] = await Promise.all([
      signInWith("google"),
      signInWith("github"),
    ]);

    expect(second.user._id).to.equal(first.user._id);
    expect(await accountsAtAddress()).to.equal(1);
  });

  it("gives the address to a sign-up or to a member who moves to it, not both (fails when only sign-ups take turns)", async () => {
    const member = await registerUser({ owner: true });
    const client = authorizedClient(member.accessToken);
    await client.post(`${SECURITY}/email`, {
      email: EMAIL,
      currentPassword: member.password,
    });
    const sent = await lastRenderedEmail(
      "EmailChangeVerification",
      (props) => CodeProps.safeParse(props).success,
    );
    const { code } = CodeProps.parse(sent?.props);
    separate = meetAtAddressLookup();

    await Promise.allSettled([
      client.post(`${SECURITY}/email/confirm`, { code }),
      signInWith("google"),
    ]);

    expect(await accountsAtAddress()).to.equal(1);
  });
});
