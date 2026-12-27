import { Controller } from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import { taskDataAPI } from "../data-api";
import { Task } from "../database";

/** The tasks of the "Custom Row Actions" demo. */
@RegisterDataController()
export class customRowActionsTaskDataAPI extends DataController(
  Task,
  {},
  Controller("/api/tasks/custom-row-actions", taskDataAPI),
) {}
