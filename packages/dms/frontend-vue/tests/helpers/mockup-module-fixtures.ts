import type {
  MockupCustomModule,
  MockupInstalledModule,
  MockupMissingModule,
} from "../../layers/dms-ui/app/entries/utils/mockup";

/** A module the spec defines, one the build has not created unless `fields` says so. */
export function customModule(
  fields: Pick<MockupCustomModule, "id" | "title" | "icon"> &
    Partial<MockupCustomModule>,
): MockupCustomModule {
  return { kind: "custom", installed: false, ...fields };
}

/** A catalog module the project runs, registering nothing unless `fields` says so. */
export function installedModule(
  fields: Pick<MockupInstalledModule, "id" | "title" | "icon" | "package"> &
    Partial<MockupInstalledModule>,
): MockupInstalledModule {
  return {
    kind: "catalog",
    installed: true,
    categories: [],
    pages: [],
    extensions: [],
    settings: [],
    ...fields,
  };
}

/** A catalog module the project does not run. */
export function missingModule(
  fields: Pick<MockupMissingModule, "id" | "title" | "icon" | "package"> &
    Partial<MockupMissingModule>,
): MockupMissingModule {
  return {
    kind: "catalog",
    installed: false,
    command: `ajs project modules add ${fields.package}`,
    ...fields,
  };
}

/** Standard custom Fleet module fixture shared across tenancy tests. */
export const FLEET = customModule({
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
});

/** Standard two-tenant fixture shared across tenancy tests. */
export const TENANTS = [
  { id: "acme", name: "Acme Logistics", plan: "Pro" },
  { id: "nordic", name: "Nordic Freight" },
];
