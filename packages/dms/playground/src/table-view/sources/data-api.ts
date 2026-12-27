import {
  Controller,
  HTTPResult,
  Parameter,
  Post,
  type QueryValue,
} from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  Mandatory,
  ModelReference,
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import { Model } from "@antelopejs/interface-database-decorators";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { RoadmapFeature, RoadmapFeatureModel } from "./database";
import { queryText } from "../../query-text";

const HTTP_NOT_FOUND = 404;
const JSON_TYPE = "application/json";

/** The roadmap features of the "Rows ordered by hand" demo, in hand order. */
@RegisterDataController()
export class roadmapFeatureDataAPI extends DataController(
  RoadmapFeature,
  TableViewRoutes.All,
  Controller("/api/playground/roadmap-features"),
) {
  @ModelReference()
  @Model(RoadmapFeatureModel)
  declare model: RoadmapFeatureModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Feature", type: new DefaultDataTypes.StringType() })
  @Mandatory("new", "edit")
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Listable()
  @Column({ name: "Area", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare area: string;

  @Listable()
  @Column({ name: "Owner", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare owner: string;

  @Listable()
  @Column({ name: "Votes", type: new DefaultDataTypes.NumberType({ min: 0 }) })
  @Access(AccessMode.ReadWrite)
  declare votes: number;

  @Listable()
  @Sortable()
  @Column({
    name: "Position",
    type: new DefaultDataTypes.NumberType(),
    isVisible: false,
  })
  @Access(AccessMode.ReadWrite)
  declare position: number;

  /** The cards' "Upvote" button, a custom row action placed by the card. */
  @Post("upvote")
  async upvote(
    @Parameter("id", "query") id: QueryValue,
    @AuthUser() _user: User,
  ) {
    const featureId = queryText(id) ?? "";
    await this.model.table
      .get(featureId)
      .update((row) => ({ votes: row.key("votes").default(0).add(1) }))
      .run();
    const feature = await this.model.get(featureId);
    if (!feature) {
      throw new HTTPResult(
        HTTP_NOT_FOUND,
        JSON.stringify({ message: "Feature not found" }),
        JSON_TYPE,
      );
    }
    return { votes: feature.votes };
  }
}
