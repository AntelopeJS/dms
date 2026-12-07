import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Form } from "@antelopejs/interface-dms/base/form";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { matrixCategory } from "../category";
import { ORDER_STATUSES, ORDERS_API, ORDERS_TOPIC } from "./data";

const PAGE_SIZE = 20;
const MIN_QUANTITY = 1;
const ORDER_URL = `${ORDERS_API}/{{row.id}}`;

const { StringType, SelectType, PriceType, NumberType, DateType } =
  DefaultDataTypes;

const statusTab = (id: string, label: string) => ({
  id,
  label,
  filter: { accessorKey: "status", mode: "is", value: id },
});

const customer = { name: "Customer", type: new StringType() };
const status = {
  name: "Status",
  type: new SelectType({ items: ORDER_STATUSES }),
};
const amount = { name: "Amount", type: new PriceType({ currency: "EUR" }) };
const quantity = {
  name: "Quantity",
  type: new NumberType({ min: MIN_QUANTITY, step: 1 }),
};
const dueDate = { name: "Due date", type: new DateType() };

@RegisterPage()
export class PageMatrixOrders extends PageController(
  "matrix-orders",
  {
    displayName: "Orders",
    icon: "i-ph-receipt",
    category: matrixCategory,
    order: 1,
    description:
      "Edit a customer, a quantity, or a due date in the grid, then reload the page to see the change kept. Set a quantity to 0, which the route refuses, or edit one order in two tabs to meet a conflict.",
  },
  DefaultLayout({ fullWidth: true }),
) {
  static grid = Matrix({
    fetchUrl: ORDERS_API,
    saveUrl: `${ORDERS_API}/save`,
    rowIdKey: "id",
    labelKey: "reference",
    conflicts: "detect",
    pageSize: PAGE_SIZE,
    defaultSort: { field: "dueDate" },
    realtimeTopic: ORDERS_TOPIC,
    capabilities: { search: true, sort: true, paginate: true, filter: true },
    tabs: [
      { id: "all", label: "All" },
      statusTab("pending", "Pending"),
      statusTab("paid", "Paid"),
      statusTab("shipped", "Shipped"),
    ],
    rowActions: {
      custom: [
        {
          label: "Open order",
          icon: "i-ph-sidebar-simple",
          target: {
            type: "drawer",
            direction: "right",
            title: "Order",
            component: Form({
              fetchUrl: ORDER_URL,
              submitUrl: ORDER_URL,
              submitUrlMethod: "PUT",
              successMessage: "Order saved",
              fields: [
                {
                  id: "customer",
                  label: "Customer",
                  type: customer.type,
                  required: true,
                },
                { id: "status", label: "Status", type: status.type },
                { id: "amount", label: "Amount", type: amount.type },
                { id: "quantity", label: "Quantity", type: quantity.type },
                { id: "dueDate", label: "Due date", type: dueDate.type },
              ],
            }),
          },
        },
      ],
    },
    columns: {
      reference: {
        name: "Reference",
        type: new StringType(),
        editable: false,
        sortable: true,
        order: 1,
      },
      customer: { ...customer, sortable: true, order: 2 },
      status: { ...status, sortable: true, filterable: true, order: 3 },
      amount: { ...amount, sortable: true, order: 4 },
      quantity: { ...quantity, sortable: true, order: 5 },
      dueDate: { ...dueDate, sortable: true, order: 6 },
    },
  });
}
