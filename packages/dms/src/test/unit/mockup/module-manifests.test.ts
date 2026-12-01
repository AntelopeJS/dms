import { expect } from "chai";
import {
  drawnWidget,
  knownModuleIds,
  manifestOf,
  MODULE_MANIFESTS,
  SIDEBAR_WIDGET_DEFAULT_HEIGHT,
} from "../../../mockup";
import {
  checkSketch,
  SIDEBAR_WIDGET_MAX_HEIGHT,
  SKETCH_MIN_HEIGHT,
} from "../../../mockup/sketch";

describe("[unit] mockup module manifests", () => {
  it("has a manifest for every id of the module store catalog (fails when a module is added to catalog.json with no manifest)", () => {
    const missing = knownModuleIds().filter(
      (id) => manifestOf(id) === undefined,
    );

    expect(missing).to.deep.equal([]);
  });

  it("has no manifest for an id the catalog lacks (fails when a removed or renamed module keeps its manifest)", () => {
    const known = knownModuleIds();
    const stray = Object.keys(MODULE_MANIFESTS).filter(
      (id) => !known.includes(id),
    );

    expect(stray).to.deep.equal([]);
  });

  it("makes saas the one module that provides tenancy, with its workspace switcher (fails when another module turns SaaS mode on or the switcher is lost)", () => {
    const tenant = knownModuleIds().filter(
      (id) => manifestOf(id)?.tenancy === true,
    );

    expect(tenant).to.deep.equal(["saas"]);
    expect(manifestOf("saas")?.widgets).to.deep.equal([
      {
        id: "saas:workspace-switcher",
        kind: "workspace-switcher",
        position: "above-search",
      },
    ]);
  });

  it("keys every widget by `<module>:<widget>` and every settings page under settings, each once (fails when an id collides with another module's or leaves settings)", () => {
    const widgets = knownModuleIds().flatMap((id) =>
      (manifestOf(id)?.widgets ?? []).map((widget) => ({
        module: id,
        id: widget.id,
      })),
    );
    for (const widget of widgets) {
      expect(widget.id.startsWith(`${widget.module}:`), widget.id).to.equal(
        true,
      );
    }
    const pageIds = knownModuleIds().flatMap((id) =>
      (manifestOf(id)?.settings ?? []).map((page) => page.id),
    );
    for (const id of pageIds) expect(id.startsWith("settings.")).to.equal(true);
    expect(new Set(pageIds).size).to.equal(pageIds.length);
    expect(new Set(widgets.map((widget) => widget.id)).size).to.equal(
      widgets.length,
    );
  });

  it("draws a sketch widget as the sketch check writes it back, at the sidebar's default height, and empties one the check refuses (fails when refused markup reaches the frame, or a widget keeps no height)", () => {
    const refused = drawnWidget({
      id: "x:gauge",
      kind: "sketch",
      title: "Gauge",
      html: "<script>alert(1)</script><p>ok</p>",
      position: "below-search",
    });
    const allowed = drawnWidget({
      id: "x:gauge",
      kind: "sketch",
      html: "<p>ok</p>",
      css: "p{color:red}",
      height: 200,
      position: "above-search",
    });

    expect(refused).to.deep.equal({
      id: "x:gauge",
      kind: "sketch",
      title: "Gauge",
      html: "",
      height: SIDEBAR_WIDGET_DEFAULT_HEIGHT,
      position: "below-search",
    });
    expect(allowed).to.deep.include({ html: "<p>ok</p>", height: 200 });
    expect(drawnWidget(MODULE_MANIFESTS.saas.widgets[0])).to.equal(
      MODULE_MANIFESTS.saas.widgets[0],
    );
  });

  it("draws every sketch widget inside the sketch rules and the sidebar's height range (fails when a manifest widget holds markup the frame refuses)", () => {
    for (const id of knownModuleIds()) {
      for (const widget of manifestOf(id)?.widgets ?? []) {
        if (widget.kind !== "sketch") continue;
        const checked = checkSketch(
          widget.css === undefined
            ? { html: widget.html }
            : { html: widget.html, css: widget.css },
        );
        expect(checked.ok, widget.id).to.equal(true);
        expect(widget.height ?? SKETCH_MIN_HEIGHT).to.be.within(
          SKETCH_MIN_HEIGHT,
          SIDEBAR_WIDGET_MAX_HEIGHT,
        );
      }
    }
  });
});
