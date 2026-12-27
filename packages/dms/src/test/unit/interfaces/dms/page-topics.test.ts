import { Controller, type ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  Events,
  type ModuleExecutionContext,
  RunWithModuleContext,
} from "@antelopejs/interface-core/modules";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as realtimeImpl from "../../../../implementations/dms/realtime";
import { Banner } from "@antelopejs/interface-dms/base/banner";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { ChartLine } from "@antelopejs/interface-dms/base/chart";
import { ChartCard } from "@antelopejs/interface-dms/base/chart-card";
import { KpiCard } from "@antelopejs/interface-dms/base/kpi-card";
import { Guard } from "@antelopejs/interface-dms/base/guard";
import { TopListCard } from "@antelopejs/interface-dms/base/top-list-card";
import { Meter } from "@antelopejs/interface-dms/base/meter";
import { StatGroup } from "@antelopejs/interface-dms/base/stat-group";
import { Tab } from "@antelopejs/interface-dms/base/tab";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableView,
  TableViewRoutes,
  tableViewPresenceTopic,
  tableViewRowTopic,
} from "@antelopejs/interface-dms/base/table-view";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  PageController,
  PageMetadata,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as realtimeInterface from "@antelopejs/interface-dms/realtime";
import { clearPageTopics, getPageTopics } from "../../../../realtime";

const TABLE = "page-topics-rows";
const LOCATION = "/api/page-topics-rows";
const TOPICS_PAGE = "page-topics";
const SHARED_PAGE = "page-topics-shared";
const CHART_TOPICS = ["page-topics:first", "page-topics:second"];
const OWN_TOPIC = "page-topics:own";
const OTHER_TOPIC = "page-topics:other";
const BANNER_TOPIC = "page-topics:banner";
const KPI_TOPIC = "page-topics:kpi";
const GUARD_TOPIC = "page-topics:guard";
const CALENDAR_TOPIC = "page-topics:calendar";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Row extends Table {
  @Field("string") declare name: string;
}

class RowModel extends BasicDataModel(Row, TABLE) {}

@RegisterDataController()
class RowsAPI extends DataController(
  Row,
  { get: TableViewRoutes.Get },
  Controller(LOCATION),
) {
  @ModelReference()
  @Model(RowModel)
  declare model: RowModel;
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadOnly)
  declare name: string;
}

class TopicsPage extends PageController(TOPICS_PAGE, {
  displayName: "Page topics",
  category: pagesCategory,
}) {
  static rows = TableView(RowsAPI);
  static trend = ChartLine({ realtimeTopic: CHART_TOPICS });
}

class SharedPage extends PageController(SHARED_PAGE, {
  displayName: "Shared page topics",
  category: pagesCategory,
}) {}

const TOPICS_PAGE_TOPICS = [
  tableViewRowTopic(LOCATION),
  tableViewPresenceTopic(LOCATION),
  ...CHART_TOPICS,
];

function moduleContext(module: string): ModuleExecutionContext {
  return { module, owner: `${module}#1` };
}

function pageFullId(page: ControllerClass): string {
  return GetMetadata(page, PageMetadata).pageInfo?.fullId ?? "";
}

function topicsOf(page: ControllerClass): string[] {
  return [...getPageTopics(pageFullId(page))];
}

function destroyModule(context: ModuleExecutionContext): void {
  RunWithModuleContext(context, () => {
    Events.ModuleDestroyed.emit(context.module);
  });
}

function attachNewDmsGeneration(): void {
  clearPageTopics(pageFullId(TopicsPage));
  clearPageTopics(pageFullId(SharedPage));
  ImplementInterface(realtimeInterface, realtimeImpl);
}

async function registerAs(context: ModuleExecutionContext): Promise<void> {
  const meta = GetMetadata(TopicsPage, PageMetadata);
  meta.SetComponent("rows", TopicsPage.rows);
  meta.SetComponent("trend", TopicsPage.trend);
  await RunWithModuleContext(context, () => meta.Register());
}

function placeChart(context: ModuleExecutionContext, topic: string): void {
  const chart = ChartLine({ realtimeTopic: topic });
  const meta = GetMetadata(SharedPage, PageMetadata);
  RunWithModuleContext(context, () => chart.onPageCreated?.(meta));
}

function registerTopicLifecycleCases(): void {
  it("brings every topic of a page back to a new DMS generation", async () => {
    const owner = moduleContext("page-topics-replay");
    await registerAs(owner);
    try {
      expect(topicsOf(TopicsPage)).to.have.members(TOPICS_PAGE_TOPICS);

      attachNewDmsGeneration();

      expect(topicsOf(TopicsPage)).to.have.members(TOPICS_PAGE_TOPICS);
    } finally {
      destroyModule(owner);
    }
  });

  it("gives a page's topics to the module whose page it is", async () => {
    const owner = moduleContext("page-topics-owner");
    await registerAs(owner);

    destroyModule(owner);

    expect(topicsOf(TopicsPage)).to.deep.equal([]);
    attachNewDmsGeneration();
    expect(topicsOf(TopicsPage)).to.deep.equal([]);
  });

  it("releases only the topics of the module that goes away", () => {
    const own = moduleContext("page-topics-own");
    const other = moduleContext("page-topics-other");
    placeChart(own, OWN_TOPIC);
    placeChart(other, OTHER_TOPIC);
    expect(topicsOf(SharedPage)).to.have.members([OWN_TOPIC, OTHER_TOPIC]);

    destroyModule(other);
    expect(topicsOf(SharedPage)).to.deep.equal([OWN_TOPIC]);

    attachNewDmsGeneration();
    expect(topicsOf(SharedPage)).to.deep.equal([OWN_TOPIC]);

    destroyModule(own);
    expect(topicsOf(SharedPage)).to.deep.equal([]);
  });

  it("keeps a topic two modules bind to a page until the last one goes away (fails when the second binding replaces the first)", () => {
    const own = moduleContext("page-topics-first");
    const other = moduleContext("page-topics-second");
    placeChart(own, OWN_TOPIC);
    placeChart(other, OWN_TOPIC);

    destroyModule(other);
    expect(topicsOf(SharedPage)).to.deep.equal([OWN_TOPIC]);

    destroyModule(own);
    expect(topicsOf(SharedPage)).to.deep.equal([]);
  });
}

function registerTopicRegistrationCases(): void {
  it("registers the topics a table view refetches its rows on", () => {
    const owner = moduleContext("page-topics-table-topic");
    const meta = GetMetadata(SharedPage, PageMetadata);
    const tables = [
      TableView(RowsAPI, { realtime: false, realtimeTopic: OWN_TOPIC }),
      TableView.fromSource({
        fetchUrl: "/api/page-topics-source",
        columns: {
          name: { name: "Name", type: new DefaultDataTypes.StringType() },
        },
        realtimeTopic: [OTHER_TOPIC],
      }),
    ];
    RunWithModuleContext(owner, () => {
      for (const table of tables) table.onPageCreated?.(meta);
    });
    try {
      expect(topicsOf(SharedPage)).to.have.members([OWN_TOPIC, OTHER_TOPIC]);
      const [own, other] = tables.map((table) => table.serializeSync().options);
      expect(own?.realtimeTopic).to.equal(OWN_TOPIC);
      expect(other?.realtimeTopic).to.deep.equal([OTHER_TOPIC]);
    } finally {
      destroyModule(owner);
    }
  });

  it("registers the topics a list block, a meter or a tab set refetches on", () => {
    const owner = moduleContext("page-topics-blocks");
    const meta = GetMetadata(SharedPage, PageMetadata);
    const blocks = [
      StatGroup({ fetchUrl: "/api/stats", realtimeTopic: OWN_TOPIC }),
      Meter({ fetchUrl: "/api/seats", realtimeTopic: [OTHER_TOPIC] }),
      Tab({ items: [], badgesUrl: "/api/counts", realtimeTopic: OWN_TOPIC }),
      StatGroup({ fetchUrl: "/api/stats" }),
    ];
    RunWithModuleContext(owner, () => {
      for (const block of blocks) block.onPageCreated?.(meta);
    });
    try {
      expect(topicsOf(SharedPage)).to.have.members([OWN_TOPIC, OTHER_TOPIC]);
    } finally {
      destroyModule(owner);
    }
  });

  it("registers the topics a chart, KPI or top list card refetches on", () => {
    const owner = moduleContext("page-topics-cards");
    const meta = GetMetadata(SharedPage, PageMetadata);
    const cards = [
      ChartCard({
        title: "Traffic",
        fetchUrl: "/api/traffic",
        realtimeTopic: OWN_TOPIC,
        chart: ChartLine(),
      }),
      TopListCard({
        title: "Slowest",
        fetchUrl: "/api/slowest",
        realtimeTopic: [OTHER_TOPIC],
      }),
      TopListCard({ title: "Quiet", fetchUrl: "/api/quiet" }),
      KpiCard({
        title: "Requests",
        fetchUrl: "/api/requests",
        realtimeTopic: KPI_TOPIC,
      }),
      KpiCard({ title: "Quiet", fetchUrl: "/api/quiet-kpi" }),
    ];
    RunWithModuleContext(owner, () => {
      for (const card of cards) card.onPageCreated?.(meta);
    });
    try {
      expect(topicsOf(SharedPage)).to.have.members([
        OWN_TOPIC,
        OTHER_TOPIC,
        KPI_TOPIC,
      ]);
    } finally {
      destroyModule(owner);
    }
  });
}

function registerPlacedTopicCases(): void {
  it("registers a fetched banner's topics on the page it is placed on", () => {
    const owner = moduleContext("page-topics-banner");
    const banner = Banner({
      fetchUrl: "/api/status",
      realtimeTopic: BANNER_TOPIC,
    });
    const meta = GetMetadata(SharedPage, PageMetadata);
    RunWithModuleContext(owner, () => banner.onPageCreated?.(meta));
    try {
      expect(topicsOf(SharedPage)).to.deep.equal([BANNER_TOPIC]);
    } finally {
      destroyModule(owner);
    }
  });

  it("registers a block's topics when its author sets onCreated too (fails when the author's callback replaces the block's own step)", () => {
    const owner = moduleContext("page-topics-author");
    const meta = GetMetadata(SharedPage, PageMetadata);
    let created = 0;
    const banner = Banner({
      fetchUrl: "/api/status",
      realtimeTopic: BANNER_TOPIC,
    }).onCreated(() => {
      created += 1;
    });
    RunWithModuleContext(owner, () => banner.onPageCreated?.(meta));
    try {
      expect(topicsOf(SharedPage)).to.deep.equal([BANNER_TOPIC]);
      expect(created).to.equal(1);
    } finally {
      destroyModule(owner);
    }
  });

  it("registers a guard's topics on the page it is placed on", () => {
    const owner = moduleContext("page-topics-guard");
    const guard = Guard({
      fetchUrl: "/api/routes/activity",
      realtimeTopic: GUARD_TOPIC,
    });
    const meta = GetMetadata(SharedPage, PageMetadata);
    RunWithModuleContext(owner, () => guard.onPageCreated?.(meta));
    try {
      expect(topicsOf(SharedPage)).to.deep.equal([GUARD_TOPIC]);
    } finally {
      destroyModule(owner);
    }
  });

  it("registers the topics a calendar refetches on, read from its source (fails when only a topic at the top level of the options is read)", () => {
    const owner = moduleContext("page-topics-calendar");
    const meta = GetMetadata(SharedPage, PageMetadata);
    const calendars = [
      Calendar({
        source: { fetchUrl: "/api/events", realtimeTopic: CALENDAR_TOPIC },
      }),
      Calendar({ source: { fetchUrl: "/api/quiet-events" } }),
    ];
    RunWithModuleContext(owner, () => {
      for (const calendar of calendars) calendar.onPageCreated?.(meta);
    });
    try {
      expect(topicsOf(SharedPage)).to.deep.equal([CALENDAR_TOPIC]);
    } finally {
      destroyModule(owner);
    }
  });

  it("unregisters one topic of a page by its registration id", () => {
    const pageId = pageFullId(SharedPage);
    const topics = realtimeImpl.internal.RegisterPageTopic;
    topics.register("page-topics-first-id", pageId, OWN_TOPIC);
    topics.register("page-topics-second-id", pageId, OTHER_TOPIC);

    topics.unregister("page-topics-first-id");
    expect(topicsOf(SharedPage)).to.deep.equal([OTHER_TOPIC]);

    topics.unregister("page-topics-second-id");
    expect(topicsOf(SharedPage)).to.deep.equal([]);
  });
}

describe("[unit] interfaces/dms/realtime — page topics", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(realtimeInterface, realtimeImpl);
    ImplementInterface(pageInterface, pageImpl);
  });

  registerTopicLifecycleCases();
  registerTopicRegistrationCases();
  registerPlacedTopicCases();
});
