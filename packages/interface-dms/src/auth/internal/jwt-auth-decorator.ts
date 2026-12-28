import type { RequestContext } from "@antelopejs/interface-api";
import { SetParameterProvider } from "@antelopejs/interface-api";
import { MakeParameterAndPropertyAndClassDecorator } from "@antelopejs/interface-core/decorators";
import { DEFAULT_TENANT_ID } from "../../constants";
import { prototypeOf } from "../../utils/internal/decorated-class";
import { isClass, isString } from "../../utils/internal/type-check";
import {
  bindVerifiedRequestPrincipal,
  holdLaterAuthenticationsUntilSettled,
  withSharedUser,
} from "./request-authenticators";

const CLASS_PROVIDER_DESCRIPTION = "authentication-class-provider";

interface VerifiedToken {
  tenantId?: string;
}

type Authenticator<T> = (token: string | undefined) => T | Promise<T>;
type Validator<T, R> = (data: T) => R | Promise<R>;

function bearerToken(ctx: RequestContext): string | undefined {
  const header = ctx.rawRequest?.headers?.authorization;
  return isString(header) ? header.split(" ")[1] : undefined;
}

function isVerifiedUser(value: unknown): value is { _id: string } {
  if (typeof value !== "object" || value === null) return false;
  const { _id }: { _id?: unknown } = value;
  return typeof _id === "string";
}

/**
 * `CreateAuthDecorator` for the DMS bearer token, which also binds the
 * verified user and tenant to the request: `getRequestTenantId` then answers
 * the tenant of a checked credential, never one read from an unverified token.
 * Applies to a parameter, a property or a class, like `CreateAuthDecorator`;
 * a validator passed to the decorator replaces the configured one, and then
 * binds nothing. `applied` learns where each decorator lands, as `Class` or
 * `Class.member`.
 *
 * @internal
 */
export function CreateJwtAuthDecorator<
  T extends VerifiedToken | undefined,
  R,
>(callbacks: {
  authenticator: Authenticator<T>;
  validator: Validator<T, R>;
  applied?: (site: string) => void;
}) {
  return MakeParameterAndPropertyAndClassDecorator(
    (target, key, index, validator?: Validator<T, R>) => {
      const validate = validator ?? callbacks.validator;
      const authenticate = async (
        ctx: RequestContext,
        earlier?: Promise<unknown>,
      ): Promise<R> => {
        const data = await callbacks.authenticator(bearerToken(ctx));
        const result = await withSharedUser(ctx, () => validate(data));
        if (!validator && data && isVerifiedUser(result)) {
          await earlier;
          bindVerifiedRequestPrincipal(ctx, {
            userId: result._id,
            tenantId: data.tenantId || DEFAULT_TENANT_ID,
          });
        }
        return result;
      };
      const provider = (ctx: RequestContext): Promise<R> =>
        validator
          ? authenticate(ctx)
          : holdLaterAuthenticationsUntilSettled(ctx, (earlier) =>
              authenticate(ctx, earlier),
            );
      if (key === undefined) {
        if (!isClass(target)) {
          throw new TypeError("A class decorator applies to a class.");
        }
        callbacks.applied?.(target.name);
        SetParameterProvider(
          prototypeOf(target),
          Symbol(CLASS_PROVIDER_DESCRIPTION),
          undefined,
          provider,
        );
        return;
      }
      const owner = isClass(target) ? target : target.constructor;
      callbacks.applied?.(`${owner.name}.${String(key)}`);
      SetParameterProvider(target, key, index, provider);
    },
  );
}
