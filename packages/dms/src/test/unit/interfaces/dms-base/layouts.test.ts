import { expect } from "chai";
import {
  DefaultLayout,
  EmptyLayout,
  FormPageLayout,
} from "@antelopejs/interface-dms/base/layouts";

describe("[unit] interfaces/dms-base/layouts", () => {
  it("makes a page full-width when no option is given", () => {
    expect(DefaultLayout().options).to.deep.equal({ fullWidth: true });
  });

  it("keeps the full-width default when only other options are given", () => {
    expect(DefaultLayout({ hideHeader: true }).options).to.deep.equal({
      fullWidth: true,
      hideHeader: true,
    });
  });

  it("lets a page opt out of full width", () => {
    expect(DefaultLayout({ fullWidth: false }).options).to.deep.equal({
      fullWidth: false,
    });
  });

  it("constrains a form page and cannot be widened by its options", () => {
    expect(FormPageLayout().options).to.deep.equal({ fullWidth: false });
    expect(FormPageLayout({ hideHeader: true }).options).to.deep.equal({
      fullWidth: false,
      hideHeader: true,
    });
  });

  it("lets a page fill the panel height, full-width by default", () => {
    expect(DefaultLayout({ fillHeight: true }).options).to.deep.equal({
      fullWidth: true,
      fillHeight: true,
    });
  });

  it("leaves the height option out unless a page asks for it", () => {
    expect(DefaultLayout().options).to.not.have.property("fillHeight");
    expect(FormPageLayout().options).to.not.have.property("fillHeight");
  });

  it("lets a form page fill the panel height too", () => {
    expect(FormPageLayout({ fillHeight: true }).options).to.deep.equal({
      fullWidth: false,
      fillHeight: true,
    });
  });

  it("frames a page without options as it always has", () => {
    expect(EmptyLayout()).to.deep.equal({
      componentName: "dms-empty-layout",
      options: {},
    });
  });

  it("passes a full-screen page's options to the empty layout", () => {
    expect(
      EmptyLayout({ hideBrand: true, hideFooter: true, fillHeight: true })
        .options,
    ).to.deep.equal({ hideBrand: true, hideFooter: true, fillHeight: true });
  });

  it("does not share the caller's options object with the empty layout", () => {
    const options = { fillHeight: true };
    const layout = EmptyLayout(options);
    options.fillHeight = false;
    expect(layout.options).to.deep.equal({ fillHeight: true });
  });

  it("returns a fresh options object per call", () => {
    const first = DefaultLayout();
    const second = DefaultLayout();
    expect(first.options).to.not.equal(second.options);
  });
});
