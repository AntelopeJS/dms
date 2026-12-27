import type {
  AddQueryInput,
  QueryStructure,
} from "@antelopejs/interface-dms-builder";
import {
  CreateCategory,
  CreatePage,
  CreateResource,
  GetPageStructure,
} from "../../../../implementations/dms-builder";
import {
  createFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "../harness";

/** The page the queries of a {@link snapshotQueryShop} app are served from. */
export const PAGE = "/shop/board";
export const PAGE_FILE = "board/page.ts";
export const MODEL_FILE = "order/database.ts";

function textField(name: string) {
  return { name, label: name, dataType: { $dataType: "string" } };
}

/** An app with an `order` resource and an empty page, kept for {@link queryShop} to start from. */
export async function snapshotQueryShop(
  extraTextFields: string[] = [],
): Promise<void> {
  createFixture();
  expectOk(
    await CreateCategory({ name: "shop", displayName: "Shop" }),
    "CreateCategory",
  );
  expectOk(
    await CreateResource({
      name: "order",
      fields: [
        { name: "amount", label: "Amount", dataType: { $dataType: "number" } },
        { name: "tax", label: "Tax", dataType: { $dataType: "number" } },
        { name: "createdAt", label: "Date", dataType: { $dataType: "date" } },
        ...["status", "region", ...extraTextFields].map(textField),
      ],
    }),
    "CreateResource",
  );
  expectOk(
    await CreatePage({
      name: "board",
      displayName: "Board",
      category: "pages.shop",
    }),
    "CreatePage",
  );
  snapshotFixture();
}

/** The app {@link snapshotQueryShop} kept, without any query. */
export function queryShop(): Fixture {
  return createFixture({ fromSnapshot: true });
}

/** Changes a file of the app as its developer would, and fails when `from` is not in it. */
export function editByHand(
  app: Fixture,
  file: string,
  from: string,
  to: string,
): void {
  const text = app.read(file);
  if (!text.includes(from)) {
    throw new Error(`${file} does not hold ${from}`);
  }
  app.write(file, text.replace(from, to));
}

export async function queryNamed(
  name: string,
  page = PAGE,
): Promise<QueryStructure> {
  const { queries } = expectOk(
    await GetPageStructure(page),
    "GetPageStructure",
  );
  const found = queries.find((query) => query.name === name);
  if (!found) {
    throw new Error(`no query named ${name} on ${page}`);
  }
  return found;
}

/** A query as an editor sends it back in a page save it did not change it in. */
export async function queryAsRead(name: string): Promise<AddQueryInput> {
  const { resource, template, params, response, compare, endpoint } =
    await queryNamed(name);
  return {
    name,
    resource: resource ?? "",
    template: template ?? "",
    params,
    response,
    compare,
    endpoint,
  };
}
