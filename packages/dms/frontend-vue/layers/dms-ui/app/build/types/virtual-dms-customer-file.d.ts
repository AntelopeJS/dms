declare module "virtual:dms-customer-file" {
  import type { CustomerFileViewer } from "#dms-ui/app/build/customer-file/customerHtml";

  const viewer: CustomerFileViewer;
  export default viewer;
}
