import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import {
  ChartDonut,
  ChartPie,
  ChartRadialBar,
} from "@antelopejs/interface-dms/base";
import { pageCategory } from "../category";

@RegisterPage()
export class PageChartCircular extends PageController("chart-circular", {
  displayName: "Circular Charts",
  icon: "i-ph-chart-pie-slice",
  category: pageCategory,
  order: 20,
  description:
    "The circular charts: a donut with a central label, a pie and a radial bar showing the average of its rings. Hover a slice for its value.",
}) {
  static donut = ChartDonut({
    title: "Donut chart",
    fetchUrl: "/api/dashboard/circular?size=5",
    centralLabel: "Channels",
    centralSubLabel: "Distribution",
  });

  static pie = ChartPie({
    title: "Pie chart",
    fetchUrl: "/api/dashboard/circular?size=4",
  });

  static radialBar = ChartRadialBar({
    title: "Radial bar chart",
    description: "Each ring is a share of a goal, 0 to 100 %",
    fetchUrl: "/api/dashboard/goals?size=4",
    showTotal: true,
  });
}
