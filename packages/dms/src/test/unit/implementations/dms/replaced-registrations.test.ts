import { ImplementInterface } from "@antelopejs/interface-core";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { expect } from "chai";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";

const TENANT = "replaced-registrations";
const DENIED = { allowed: false, code: "suspended" } as const;

const { RegisterTenantAccessGate, CheckTenantAccess } = tenantAccessInterface;
const { RegisterPermissionsResolver, ApplyPermissionsResolvers } =
  permissionsResolverInterface;
const { RegisterTenantAccessGate: gates } = tenantAccessInterface.internal;
const { RegisterPermissionsResolver: resolvers } =
  permissionsResolverInterface.internal;

const allowing = (id: string) => ({
  id,
  order: 0,
  gate: () => ({ allowed: true }) as const,
});
const denying = (id: string) => ({ id, order: 1, gate: () => DENIED });

describe("[unit] a registration replaced under its id", () => {
  before(() => {
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
  });

  it("keeps the newer gate when the module of the earlier one unloads (fails when a gate is removed by its id)", async () => {
    const earlier = allowing("replaced-gate");
    const newer = denying("replaced-gate");
    RegisterTenantAccessGate(earlier);
    RegisterTenantAccessGate(newer);

    gates.unregister(earlier);
    const answer = await CheckTenantAccess("user", TENANT);
    gates.unregister(newer);

    expect(answer).to.deep.equal(DENIED);
    expect(await CheckTenantAccess("user", TENANT)).to.deep.equal({
      allowed: true,
    });
  });

  it("asks every gate when one unloads during its own check (fails when the live list is walked)", async () => {
    const leaving = {
      ...allowing("leaving-gate"),
      gate: () => {
        gates.unregister(leaving);
        return { allowed: true } as const;
      },
    };
    const next = denying("next-gate");
    RegisterTenantAccessGate(leaving);
    RegisterTenantAccessGate(next);

    const answer = await CheckTenantAccess("user", TENANT);
    gates.unregister(next);

    expect(answer).to.deep.equal(DENIED);
  });

  it("keeps the newer resolver when the module of the earlier one unloads (fails when a resolver is removed by its id)", async () => {
    const earlier = {
      id: "replaced-resolver",
      order: 0,
      resolver: (_user: string, _tenant: string, held: Set<string>) => held,
    };
    const newer = { ...earlier, resolver: () => new Set<string>() };
    RegisterPermissionsResolver(earlier);
    RegisterPermissionsResolver(newer);

    resolvers.unregister(earlier);
    const held = await ApplyPermissionsResolvers(
      "user",
      TENANT,
      new Set(["secret.read"]),
      {},
    );
    resolvers.unregister(newer);

    expect([...held]).to.deep.equal([]);
  });
});
