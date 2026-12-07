import { z } from "zod";
import { runDoctor, SuppressionsError } from "../../doctor";
import { JsonValueSchema } from "../json";
import { defineTool, jsonResult, textResult } from "../tool";

/** `dms_doctor`: what the project got wrong, read from the registries the DMS built at startup. */
export const doctorTool = defineTool({
  name: "dms_doctor",
  title: "Check the project for security mistakes",
  description:
    "Runs the DMS doctor over the registries the backend built at startup and answers { done, findings: [{ check, subject, source: { symbol, file?, line? }, message, fix, pages }] }, sorted. `done` is true when no finding is left. Checks: unguarded-route (a route no auth guard protects), action-permission-unchecked (a row action, button or header button gated by a permission whose route does not check it), block-url-unguarded (a block reads or writes an unguarded route), default-routes (a data controller mounts DefaultRoutes, which check no permission), untenanted-model (in SaaS mode, a data controller reads one model for every tenant), select-field-default-granted (a @Select field answered to every member), exported-field-hidden (an @Exported field no table view shows). Fix each finding at its source and call again until done is true. A finding the project accepts is listed in dms-doctor.suppressions.json at its root, as [{ check, subject, reason }]. The answer holds route paths, class and field names and page ids, never a row value. Development only.",
  effect: "read",
  input: z.object({}),
  async run() {
    try {
      return jsonResult(JsonValueSchema.parse(await runDoctor()));
    } catch (error) {
      if (error instanceof SuppressionsError) {
        return textResult(error.message, true);
      }
      throw error;
    }
  },
});
