import {
  type DeepPartial,
  GetModel,
} from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import type { AxiosResponse } from "axios";
import { expect } from "chai";
import { SignInAttemptsModel } from "../../db/models";
import { storedUser } from "./two-factor";

const HTTP_MULTIPLE_CHOICES = 300;

/** Columns another request writes while the one under test runs. */
const MEANWHILE = {
  name: "Renamed meanwhile",
  authKey: "key-rotated-meanwhile",
  twoFactorTotpLastStep: 7,
} satisfies Partial<User>;

type ValidateOptions = NonNullable<Parameters<UserModel["insert"]>[1]>;

type MeanwhileColumn = keyof typeof MEANWHILE;

type Effect = () => Promise<void>;

/** Puts back the `method` a test replaces on a model's prototype. */
function restorer(
  prototype: UserModel | SignInAttemptsModel,
  method: "update" | "recordTwoFactorAttempt",
): () => void {
  const own = Object.getOwnPropertyDescriptor(prototype, method);
  return () => {
    if (own) Object.defineProperty(prototype, method, own);
    else Reflect.deleteProperty(prototype, method);
  };
}

/** Every column {@link writeMeanwhile} writes. */
const EVERY_COLUMN: MeanwhileColumn[] = [
  "name",
  "authKey",
  "twoFactorTotpLastStep",
];

/** Writes columns on the account as another request would. */
export async function writeMeanwhile(userId: string): Promise<void> {
  await GetModel(UserModel).table.get(userId).update(MEANWHILE).run();
}

/** Expects `user` to hold what {@link writeMeanwhile} wrote in `columns`. */
export function expectKept(user: User, columns = EVERY_COLUMN): void {
  for (const column of columns)
    expect(user[column], column).to.equal(MEANWHILE[column]);
}

/** Runs `act` with `effect` run right before the next `UserModel.update` writes. */
export async function beforeAccountWrite(
  effect: Effect,
  act: () => Promise<void>,
): Promise<void> {
  const restore = restorer(UserModel.prototype, "update");
  UserModel.prototype.update = async function (
    this: UserModel,
    first: string | (DeepPartial<User> & { _id: string }),
    second?: DeepPartial<User> | ValidateOptions,
  ) {
    restore();
    await effect();
    if (!isString(first)) return this.update(first);
    const columns: DeepPartial<User> = {};
    Object.assign(columns, second);
    Reflect.setPrototypeOf(columns, Reflect.getPrototypeOf(second ?? columns));
    return this.update(first, columns);
  };
  try {
    await act();
  } finally {
    restore();
  }
}

/**
 * Sends a request with {@link writeMeanwhile} run after it read the account
 * and before it writes it, and answers the account it leaves.
 */
export async function raced(
  userId: string,
  send: () => Promise<AxiosResponse>,
): Promise<User> {
  await beforeAccountWrite(
    () => writeMeanwhile(userId),
    async () => {
      const answer = await send();
      expect(answer.status, JSON.stringify(answer.data)).to.be.below(
        HTTP_MULTIPLE_CHOICES,
      );
    },
  );
  return storedUser(userId);
}

/** Sends a two-factor code with `effect` run after the account was read and before the code is checked. */
export async function beforeCodeCheck(
  effect: Effect,
  send: () => Promise<AxiosResponse>,
): Promise<AxiosResponse> {
  const restore = restorer(
    SignInAttemptsModel.prototype,
    "recordTwoFactorAttempt",
  );
  SignInAttemptsModel.prototype.recordTwoFactorAttempt = async function (
    this: SignInAttemptsModel,
    ...args
  ) {
    restore();
    await effect();
    return this.recordTwoFactorAttempt(...args);
  };
  try {
    return await send();
  } finally {
    restore();
  }
}
