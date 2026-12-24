import {
  ChartCard,
  ChartColumn,
  KeyValueList,
  KpiCard,
  PeriodSelector,
} from "@antelopejs/interface-dms/base";
import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-registry";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { Grid, GridRow } from "@antelopejs/interface-dms/base/grid";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import { HttpMethod } from "@antelopejs/interface-dms/base/types/http";
import type { Component } from "@antelopejs/interface-dms/component";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { pageCategory } from "../chart/category";
import { aiOrdersDataAPI } from "./orders";

export const AI_BLOCKS_PAGE_ID = "ai-blocks";
export const FIGURES_ROUTE = "/api/ai-blocks/figures";
export const ANALYST_ROUTE = "/api/ai-blocks/analyst";
const SCOPE_ID = "main";
const CHANNEL_SHARES = "AiChannelShares";
const READ_ROWS = 5;

RegisterBlockType({
  type: CHANNEL_SHARES,
  componentName: CHANNEL_SHARES,
  meta: {
    name: "Channel shares",
    icon: "i-ph-chart-pie-slice",
    description: "Each sales channel's share of the revenue, of all time.",
    group: "data",
    level: "molecule",
    madeOf: ["card"],
  },
  read: {
    source: { url: `${FIGURES_ROUTE}/shares` },
    answer: {
      list: "shares",
      fields: [
        { field: "channel", header: "Channel", type: "string" },
        { field: "percent", header: "Share in percent", type: "number" },
      ],
    },
  },
});

function besideItsReading(id: string, block: Component, reading = id) {
  return GridRow()
    .child(id, block)
    .child(
      `${id}Reading`,
      KeyValueList({
        title: "What the AI analyst reads",
        fetchUrl: `${ANALYST_ROUTE}?block=${reading}`,
        periodScope: SCOPE_ID,
        skeletonCount: READ_ROWS,
      }),
    );
}

@RegisterPage()
export class PageAiBlocks extends PageController(AI_BLOCKS_PAGE_ID, {
  displayName: "Blocks the AI analyst reads",
  icon: "i-ph-sparkle",
  category: pageCategory,
  order: 90,
  description:
    "Each block beside what the AI analyst's own tools read of it, over the same period. Change the period, or hide Amount in Settings, Hide fields from AI, and compare again.",
}) {
  static period = PeriodSelector({
    id: SCOPE_ID,
    defaultPreset: "last-90-days",
    defaultComparison: "previous-period",
    align: "right",
  });

  static blocks = Grid({ gap: "1rem" })
    .child(
      "figure",
      besideItsReading(
        "revenue",
        KpiCard({
          title: "Revenue",
          icon: "i-ph-currency-eur",
          fetchUrl: `${FIGURES_ROUTE}/revenue`,
          periodScope: SCOPE_ID,
          valueFormat: "currency",
        }),
      ),
    )
    .child(
      "chart",
      besideItsReading(
        "monthly",
        ChartCard({
          title: "Revenue by month",
          fetchUrl: `${FIGURES_ROUTE}/monthly`,
          periodScope: SCOPE_ID,
          valueFormat: "currency",
          chart: ChartColumn({ height: "240px" }),
        }),
        "monthly.series",
      ),
    )
    .child(
      "custom",
      besideItsReading(
        "shares",
        CustomComponent(CHANNEL_SHARES)
          .options({ title: "Channel shares" })
          .meta({ name: "Channel shares", icon: "i-ph-chart-pie-slice" }),
      ),
    )
    .child(
      "hidden",
      besideItsReading(
        "margin",
        KpiCard({
          title: "Margin (hidden from AI)",
          icon: "i-ph-eye-slash",
          fetchUrl: `${FIGURES_ROUTE}/margin`,
          periodScope: SCOPE_ID,
          valueFormat: "currency",
        }),
      ),
    )
    .child(
      "posted",
      besideItsReading(
        "posted",
        KpiCard({
          title: "Orders (read with POST)",
          icon: "i-ph-paper-plane-tilt",
          fetchUrl: `${FIGURES_ROUTE}/posted`,
          fetchUrlMethod: HttpMethod.post,
        }),
      ),
    )
    .child(
      "ofUrl",
      besideItsReading(
        "channel",
        KpiCard({
          title: "Revenue of the channel in the URL",
          icon: "i-ph-link",
          fetchUrl: `${FIGURES_ROUTE}/channel?name={{query.channel}}`,
          valueFormat: "currency",
        }),
      ),
    )
    .child(
      "undeclared",
      besideItsReading(
        "undeclared",
        KpiCard({
          title: "Orders (fields not declared)",
          icon: "i-ph-question",
          fetchUrl: `${FIGURES_ROUTE}/undeclared`,
        }),
      ),
    );

  static orders = TableView(aiOrdersDataAPI, {
    caption: "Orders behind the figures",
  });
}
