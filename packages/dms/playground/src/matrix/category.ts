import { Category } from "@antelopejs/interface-dms/page";
import { componentsSection } from "../sections";

/** Right after the Table View (30): a grid edited in place sits next to the table it complements. */
export const matrixCategory = Category("matrix", {
  displayName: "Matrix",
  icon: "i-ph-grid-nine",
  order: 32,
  category: componentsSection,
});

/** The root of the demos' API routes. */
export const MATRIX_API = "/api/playground/matrix";
