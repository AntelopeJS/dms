import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import {
  BlockFunctions,
  KeyValueList,
  LiveToggle,
  StatGroup,
} from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Form, FormEvents } from "@antelopejs/interface-dms/base/form";
import {
  DefaultLayout,
  type PageHeaderButton,
} from "@antelopejs/interface-dms/base/layouts";
import { blocksCategory } from "./category";

const WORKSPACE_API = "/api/blocks-feed/workspace";
const WORKSPACE_BLOCK = "workspace";
const FIGURES_BLOCKS = "figures";
const MAX_RATE_SECONDS = 2;

const reloadButton = (
  id: string,
  label: string,
  refreshBlocks?: string,
): PageHeaderButton => ({
  id,
  label,
  icon: "i-ph-arrow-clockwise",
  refreshBlocks,
  target: {
    type: "api",
    method: "POST",
    url: "/api/blocks/facts/bump",
    successMessage: label,
  },
});

@RegisterPage()
export class PageBlocksRefresh extends PageController(
  "blocks-refresh",
  {
    displayName: "Named refresh",
    icon: "i-ph-arrows-clockwise",
    category: blocksCategory,
    order: 65,
    description:
      'Three blocks read a route. Saving the form reads "workspace" again and leaves the two "figures" alone; the header buttons name the figures, nothing, or a name no block has. Pause the page: a named block still reads.',
    live: { maxRate: MAX_RATE_SECONDS },
  },
  DefaultLayout({
    headerActions: [
      reloadButton("figures", "Reload the figures", FIGURES_BLOCKS),
      reloadButton("page", "Reload the page"),
      reloadButton("unknown", "Reload an unknown name", "nowhere"),
    ],
  }),
) {
  static toggle = LiveToggle({ align: "right" });

  static summary = KeyValueList({
    title: "Workspace",
    fetchUrl: `${WORKSPACE_API}/summary`,
    skeletonCount: 3,
  }).refreshName(WORKSPACE_BLOCK);

  static stats = StatGroup({
    fetchUrl: "/api/blocks/stats",
    skeletonCount: 5,
  }).refreshName(FIGURES_BLOCKS);

  static facts = KeyValueList({
    title: "Customer",
    columns: 2,
    fetchUrl: "/api/blocks/facts",
    skeletonCount: 7,
  }).refreshName(FIGURES_BLOCKS);

  static form = Form({
    fetchUrl: WORKSPACE_API,
    submitUrl: WORKSPACE_API,
    fields: [
      {
        id: "name",
        label: "Workspace name",
        type: new DefaultDataTypes.StringType({ maxLength: 60 }),
        required: true,
      },
    ],
  }).watch(FormEvents.SUBMIT_SUCCESS, BlockFunctions.REFRESH_PAGE, {
    params: { blocks: WORKSPACE_BLOCK },
  });
}
