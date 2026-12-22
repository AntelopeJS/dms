import type {
  MockupCategory,
  MockupPageState,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import { mockupPage } from "./mockup-runtime";

/** The sidebar's sections of the CRM, after the default one, which holds its dashboard. */
export const CRM_CATEGORIES: MockupCategory[] = [
  { id: "sales", title: "Sales", icon: "i-ph-handshake" },
  { id: "customers", title: "Customers", icon: "i-ph-users-three" },
  { id: "billing", title: "Billing", icon: "i-ph-bank" },
  { id: "service", title: "Service", icon: "i-ph-wrench" },
];

const MOCKUP_PATH = "/studio/atelier";
const LINK = /\/studio\/atelier\?page=([a-z-]+)/g;

const linkTo = (page: string) => `${MOCKUP_PATH}?page=${page}`;

const button = (label: string, page: string) => ({
  label,
  target: { type: "page" as const, url: linkTo(page) },
});

/** A page as the backend compiles it, its `links` those its header and its blocks hold. */
function page(
  overrides: Partial<MockupPageState> & Pick<MockupPageState, "id" | "title">,
): MockupPageState {
  const content = JSON.stringify([overrides.headerActions, overrides.tree]);
  const links = [
    ...new Set([...content.matchAll(LINK)].map((match) => match[1] ?? "")),
  ];
  return mockupPage({ paths: {}, links, ...overrides });
}

interface CrmObject {
  category: string;
  /** The list page's id and title. */
  list: [id: string, title: string];
  /** The id of the page of one record, which its forms are named after. */
  record: string;
  /** The forms it has a page for. */
  forms: ("new" | "edit")[];
  /** The buttons of the record's header, as label and page. */
  buttons?: [label: string, page: string][];
}

/** The pages of one object of the CRM: its list, its record under it, and its forms. */
function objectPages({
  category,
  list: [list, title],
  record,
  forms,
  buttons = [],
}: CrmObject): MockupPageState[] {
  const hasNew = forms.includes("new");
  const hasEdit = forms.includes("edit");
  const under = { category, menu: false } as const;
  const route = { param: "id", sample: "r1" };
  return [
    page({
      id: list,
      title,
      category,
      tree: [
        {
          type: "TableView",
          options: {
            rowActions: { add: hasNew, edit: false, details: true },
            formPages: {
              new: hasNew ? linkTo(`${record}-new`) : "",
              edit: "",
              view: `${linkTo(record)}&record=:id`,
            },
          },
        },
      ],
    }),
    ...(hasNew
      ? [
          page({
            ...under,
            id: `${record}-new`,
            title: `New ${record}`,
            parent: list,
            tree: [{ type: "Form", options: { backTo: linkTo(list) } }],
          }),
        ]
      : []),
    page({
      ...under,
      id: record,
      title: record,
      parent: list,
      route,
      headerActions: [
        ...(hasEdit ? [button("Edit", `${record}-edit`)] : []),
        ...buttons.map(([label, target]) => button(label, target)),
      ],
      tree: [
        {
          type: "ResourceForm",
          options: { mode: "view", backTo: linkTo(list) },
        },
      ],
    }),
    ...(hasEdit
      ? [
          page({
            ...under,
            id: `${record}-edit`,
            title: `Edit ${record}`,
            parent: record,
            route,
            tree: [
              {
                type: "ResourceForm",
                options: { mode: "edit", backTo: linkTo(record) },
              },
            ],
          }),
        ]
      : []),
  ];
}

/**
 * The 28 pages of a CRM, as the backend compiles them from a spec with no
 * field for the Overview: a dashboard, a planning, and eight objects in four
 * sections, each a list, a record and its forms, joined by the buttons of
 * their records.
 */
export function crmPages(): MockupPageState[] {
  return [
    page({
      id: "dashboard",
      title: "Dashboard",
      tree: [
        {
          type: "Card",
          options: {
            actions: [
              { label: "Chase payments", to: linkTo("invoices") },
              { label: "Quote to sign", to: linkTo("quote") },
              { label: "Order to ship", to: linkTo("order") },
            ],
          },
        },
      ],
    }),
    ...objectPages({
      category: "sales",
      list: ["leads", "Leads"],
      record: "lead",
      forms: ["new", "edit"],
      buttons: [
        ["Qualify", "customer-new"],
        ["Create quote", "quote-new"],
      ],
    }),
    ...objectPages({
      category: "sales",
      list: ["quotes", "Quotes"],
      record: "quote",
      forms: ["new", "edit"],
      buttons: [
        ["Turn into order", "order"],
        ["Invoice it", "invoice"],
      ],
    }),
    ...objectPages({
      category: "sales",
      list: ["orders", "Orders"],
      record: "order",
      forms: [],
      buttons: [["Plan installation", "ticket"]],
    }),
    ...objectPages({
      category: "customers",
      list: ["customers", "Customers"],
      record: "customer",
      forms: ["new", "edit"],
      buttons: [["New quote", "quote-new"]],
    }),
    ...objectPages({
      category: "customers",
      list: ["contacts", "Contacts"],
      record: "contact",
      forms: ["new"],
    }),
    ...objectPages({
      category: "billing",
      list: ["invoices", "Invoices"],
      record: "invoice",
      forms: ["edit"],
      buttons: [["Record payment", "payment"]],
    }),
    ...objectPages({
      category: "billing",
      list: ["payments", "Payments"],
      record: "payment",
      forms: [],
    }),
    ...objectPages({
      category: "service",
      list: ["tickets", "Service tickets"],
      record: "ticket",
      forms: ["new", "edit"],
      buttons: [["Open customer", "customer"]],
    }),
    page({
      id: "planning",
      title: "Planning",
      category: "service",
      custom: true,
      tree: [
        {
          type: "sketch",
          options: {
            html: `<main><h2>This week</h2><a class="btn" href="${linkTo("ticket-new")}">Add a visit</a></main>`,
          },
        },
      ],
    }),
  ];
}
