---
title: Studio code map
description: Which file owns each part of the Studio's mockup viewer and of the design system package, the hooks the tests select, and the tests and journeys that cover each part.
mode: reference
---

The Studio's mockup viewer lives in the Vue layer, under `build/components/block-preview/` and `build/composables/block-preview/` of [`dms-ui/app`](packages/dms/frontend-vue/layers/dms-ui/app). The design system it draws with lives in [`packages/dms-design`](packages/dms-design). This page names the file that owns each part, so a change starts at its owner. The docs check of `ci / checks` follows every link below: a file that moves fails it until this page follows.

In the link texts, `B/` stands for `packages/dms/frontend-vue/layers/dms-ui/app/build/`, `C/` for `B/components/block-preview/`, `K/` for `B/composables/block-preview/` and `T/` for `B/utils/`. The link always holds the full path.

## The viewer has five modes

`/studio/:name` is [`MockupPage`](packages/dms/src/mockup/page.ts), which draws the `DmsMockupViewer` component. Each page the viewer shows is an iframe on `/dms-preview`, [`DocsPreviewPage`](packages/dms/src/pages/public/preview/index.ts), which draws `DmsBlockPreview`.

[`mockupModes.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupModes.ts) defines five modes, `pages`, `flows`, `questions`, `design` and `build`. **Build it** opens the last one, which the top bar's switch does not list. The Overview is the Pages mode with no `?page=` in the URL, and the Database explorer is an overlay on the Pages canvas, though the top bar's switch shows it as a choice of its own.

| File | Owns |
| --- | --- |
| [`MockupViewer.vue`](packages/dms/frontend-vue/layers/dms-ui/app/components/block-preview/MockupViewer.vue) | `DmsMockupViewer`: reads the name, `?width` and `?tenant` from the route and mounts the workbench |
| [`C/MockupWorkbench.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupWorkbench.vue) | The shell: top bar, banners, each mode kept mounted once opened, dialogs, search |
| [`K/useMockupWorkbench.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupWorkbench.ts) | Wires the viewer: session, spec, catalog, panels, pages, database, locks, editing, Overview, pins, tools, shortcuts, page frame, design, versions |
| [`C/MockupPagesMode.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupPagesMode.vue) | Pages mode: the page canvas, the Overview, the Database overlay and the side drawers |
| [`C/MockupOverview.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverview.vue), [`K/useMockupOverview.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupOverview.ts), [`C/MockupOverviewSpaces.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverviewSpaces.vue) | The Overview: every page as a frame on one canvas, and the Space control that keeps one space's pages |
| [`C/MockupOverviewStates.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverviewStates.vue), [`T/mockupPageStates.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupPageStates.ts) | The states of a page on the Overview: the badge under the page, the tray of their pictures it unfolds, and the hidden frames that draw them; a page drawn in one of its states, and the id its picture is kept under |
| [`C/flows/`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/flows), [`K/useMockupFlows.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupFlows.ts), [`T/mockupFlows.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupFlows.ts), [`T/mockupFlowLayout.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupFlowLayout.ts) | Flows mode: the list by role and chapter (`MockupFlowList`), the canvas of the flow shown (`MockupFlowCanvas`, `MockupFlowStep`, `MockupFlowCard`), the flows of the space shown, and where each step and branch sits |
| [`C/questions/`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/questions), [`K/useMockupQuestions.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupQuestions.ts), [`T/mockupQuestions.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupQuestions.ts) | Questions mode: the questions for the customer by tab and addressee (`MockupQuestionsMode`, `MockupQuestionRow`), the form that adds or edits one (`MockupQuestionModal`), their search and groups; the folder the server keeps in [`questions.ts`](packages/dms/src/mockup/questions.ts) |
| [`C/MockupPictureFrames.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupPictureFrames.vue) | The hidden frames that draw the pictures of the pages and states the Overview or the Flows mode lacks |
| [`T/mockupOverviewSections.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupOverviewSections.ts) | Where each page sits on the Overview, by category: plain functions of the pages, with no viewer |
| [`T/mockupOverviewArrows.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupOverviewArrows.ts), [`T/mockupOverviewRoutes.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupOverviewRoutes.ts), [`T/mockupPageExits.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupPageExits.ts) | The Overview's arrows, the way they run around the pages, and the buttons that name them |
| [`C/MockupDatabase.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupDatabase.vue) | The Database explorer overlay, its data and its diagram |
| [`C/design-system/MockupDesignMode.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/MockupDesignMode.vue) | Design system mode: settings, specimen board and Components canvas |
| [`C/build-page/`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/build-page) | The build page: `MockupBuildPlanBar` before a build or `MockupBuildRunBar` during and after it, over the list (`MockupBuildList`) and the entry picked (`MockupBuildDetail`) |
| [`K/useMockupBuildList.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupBuildList.ts), [`T/mockupBuildList.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupBuildList.ts), [`K/useMockupBuildVisits.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupBuildVisits.ts) | The build page's groups and filter, the entry picked, following the agent; where its clicks lead and the way back |
| [`K/useBuildPreviews.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useBuildPreviews.ts), [`T/mockupBuiltPage.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupBuiltPage.ts) | The build page's images: the hidden frames that draw those missing, the app's page beside the mockup's, which [`built-pages.ts`](packages/dms/src/mockup/built-pages.ts) serves, and the outlines of their changes |
| [`K/useMockupBuild.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupBuild.ts), [`T/mockupBuildPlan.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupBuildPlan.ts), [`T/mockupBuildRun.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupBuildRun.ts) | The ticked pages, the start, a page run again and the end of a build; what a build does with each page; the build the server keeps in [`build-run.ts`](packages/dms/src/mockup/build-run.ts) |
| [`K/useMockupRoutePage.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupRoutePage.ts) | The URL state: `?page`, `?record`, `?state`, `?store`, `?mode`, `?component`, `?focus`, `?flow` |
| [`K/useWorkbenchDesign.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useWorkbenchDesign.ts) | The Design system state that outlives a switch of mode |

## Page frames

The viewer, the parent, talks to each frame through `postMessage`. The parent side and the frame side each own half of the protocol.

| File | Owns |
| --- | --- |
| [`T/blockPreviewMessages.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/blockPreviewMessages.ts) | The protocol: the `render` and `theme` messages into the frame, the union of messages out of it, and their parsers. The `blockPreview*.ts` files beside it hold its sub-families |
| [`K/usePreviewFrame.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/usePreviewFrame.ts) | Parent side: the `hello` and `ready` handshake, `post`, `capture()` |
| [`K/useMockupPageFrame.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPageFrame.ts) | The page frame: posts renders and variables, takes the frame's layout, select, open and zoom reports |
| [`K/useMockupFrameRender.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupFrameRender.ts), [`K/useMockupFrameSize.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupFrameSize.ts), [`K/useMockupPageZoom.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPageZoom.ts) | The `render` message to post, the frame's size from the zoom, the zoom around a point |
| [`K/useMockupActivation.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupActivation.ts), [`K/useMockupViewerActivation.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupViewerActivation.ts) | Boot and swap: the capture shows until the frame reports `drawn`, then the frame fades in |
| [`K/useMockupLayout.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupLayout.ts) | The boxes of blocks and items the frame reports, and the selected box |
| [`BlockPreview.vue`](packages/dms/frontend-vue/layers/dms-ui/app/components/block-preview/BlockPreview.vue), [`C/BlockPreviewWindow.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/BlockPreviewWindow.vue) | Inside the frame: `DmsBlockPreview`, and the window a page state opens over the page |
| [`K/useBlockPreviewEmbed.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useBlockPreviewEmbed.ts) | Frame side: applies renders, themes and variables, reports `ready` and height, answers `capture`. [`previewLayoutReports.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/previewLayoutReports.ts) beside it reports where the blocks sit |
| [`K/useBlockInspector.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useBlockInspector.ts) | Frame side: the hover outline and the click that picks a block, an item or the header. It is not the inspector panel |
| [`C/MockupOverviewSlot.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverviewSlot.vue), [`K/useLiveSlots.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useLiveSlots.ts) | The Overview's live frames: a small pool of iframes it reuses |

## Captures

A capture is the image of a page that the Overview and the Studio's list draw in place of a live frame. The `pin-capture` and `place-capture` hooks name pointer-capture layers, not images.

1. [`C/MockupOverviewSlot.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverviewSlot.vue) asks for a capture once its frame drew the current page and the camera rests. While the camera moves, it hands its frame no page and holds the capture under way with a `hold` message, and the Overview shows an image that lands then only once the camera rests.
2. `usePreviewFrame().capture()` posts the request of [`T/blockPreviewCapture.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/blockPreviewCapture.ts).
3. In the frame, [`K/previewCapture.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/previewCapture.ts) waits for fonts, data and quiet markup, then draws the page as an image, one task per step (clone, markup, each drawing), each waiting while the frame is held, with [`K/previewCaptureAssets.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/previewCaptureAssets.ts) inlining its fonts and images.
4. [`K/useOverviewCaptures.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useOverviewCaptures.ts) keeps one capture per page and color scheme, in [`T/mockupCaptures.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupCaptures.ts), and sends the first page's capture as the mockup's card image.
5. [`K/usePersistedCaptures.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/usePersistedCaptures.ts) reads the stored captures once per session and queues the uploads to [`page-capture-routes.ts`](packages/dms/src/mockup/page-capture-routes.ts).

[`C/MockupOverviewFrameImage.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupOverviewFrameImage.vue) draws a capture, a stale image or a placeholder. The Studio's list redraws its cards in [`B/mockups/useMockupCardCapture.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/mockups/useMockupCardCapture.ts).

## Canvas selection and camera

| File | Owns |
| --- | --- |
| [`K/useMockupEditing.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupEditing.ts) | Edit mode on the page: every action is one edit of [`T/mockupEdit.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/mockupEdit.ts), whose result picks the selection |
| [`K/useMockupDropping.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupDropping.ts) | A drag over the page and a block armed from the catalog: where each would land, and the drop |
| [`K/useInlineText.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useInlineText.ts) | A text double-clicked on the page and edited in place |
| [`K/useMockupNodeActions.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupNodeActions.ts) | Move, duplicate and remove the selected block, and select its neighbour |
| [`K/useMockupPageSelection.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPageSelection.ts), [`K/useLayerDragging.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useLayerDragging.ts) | The page header as the selection; the drag in the Layers tab |
| [`C/MockupEditOverlay.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupEditOverlay.vue) | What edit mode draws over the frame: outline, block toolbar, drag handle, drop line, inline text |
| [`K/useMockupLocks.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupLocks.ts), [`K/useMockupToolModes.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupToolModes.ts) | The block another viewer holds; which of Preview, Comment and an armed block is on |
| [`K/useComponentsCanvas.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useComponentsCanvas.ts) | The Components canvas of the Design system tab: its selection, the `?component=` key, its cameras |
| [`K/useComponentsFocus.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useComponentsFocus.ts) | Measuring its cards, the fit each selection owes, the arrow keys, Enter and Escape |
| [`C/design-system/components/ComponentsCanvas.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/ComponentsCanvas.vue) | Its viewport: the board's column, presses on bare canvas, the minimap |
| [`C/design-system/components/ComponentsLanes.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/ComponentsLanes.vue), [`K/componentsLanes.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/componentsLanes.ts) | Its lanes of cards, and where each lane sits |
| [`K/useCanvasCamera.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useCanvasCamera.ts), [`K/mockupCanvasCameras.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/mockupCanvasCameras.ts) | The camera every canvas shares: fit, ease, rest; the Overview's and the page's cameras |
| [`C/MockupCanvas.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCanvas.vue), [`useCanvasInput.ts`](packages/dms/frontend-vue/layers/dms-ui/app/components/flow-canvas/useCanvasInput.ts) | The pannable world of the Overview and of the Components canvas; pointer and wheel input |
| [`C/MockupCanvasTools.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCanvasTools.vue), [`K/useMockupViewerShortcuts.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupViewerShortcuts.ts) | The canvas toolbar of each mode; every key of the viewer |

## Inspectors

| File | Owns |
| --- | --- |
| [`C/MockupInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupInspector.vue) | The block inspector, the right drawer of Pages: content and style fields, issues, replace, convert, ask AI |
| [`C/MockupPageStatePicker.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupPageStatePicker.vue) | The page tab's picker of the page's states, which draws the page in the one picked |
| [`C/MockupPageInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupPageInspector.vue) | The page's settings, while no block is selected |
| [`C/MockupDrawer.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupDrawer.vue), [`K/useMockupPanels.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPanels.ts) | The side drawers: folded or open, and their width |
| [`C/design-system/DesignInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/DesignInspector.vue) | The Design system's settings, the left drawer of the Design system tab, at the Simple and Advanced levels |
| [`C/design-system/DesignSystemMenu.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/DesignSystemMenu.vue) | Its top row: the select of design systems and the "…" menu with history, duplicate, platform, delete and the starting points |
| [`C/design-system/components/ComponentsInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/ComponentsInspector.vue) | The Components inspector: an atom's variants and its tuner |
| [`C/design-system/components/CompositionInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/CompositionInspector.vue) | A named composition: its props, atoms, places and history |
| [`C/MockupDatabaseTableInspector.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupDatabaseTableInspector.vue) | The table inspector of the Database diagram |

## Top bar

[`C/MockupTopBar.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupTopBar.vue) sits in the Studio's header, [`B/components/studio/StudioHeader.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/studio/StudioHeader.vue), which draws **App**, the logo and **Mockups**, the first place of the path, on every page of the Studio. The top bar adds the rest of the path, search, the Pages, Database and Design system switch, the Preview toggle, Build and its menu, the Health chip and the "…" menu: history, PDF export, export for a customer and import of their comments, own agent, shortcuts and width.

| File | Owns |
| --- | --- |
| [`C/MockupTitle.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupTitle.vue) | The mockup in the path: its title, a link to the diagram from a place under it, and renaming it |
| [`C/MockupSearch.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupSearch.vue), [`K/useMockupSearch.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupSearch.ts) | Search, on Ctrl+K |
| [`C/MockupHistoryPanel.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupHistoryPanel.vue), [`K/useMockupVersions.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupVersions.ts) | Versions and the history panel |
| [`C/MockupHealthPanel.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupHealthPanel.vue), [`K/useDesignHealth.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useDesignHealth.ts) | Health |
| [`C/MockupShortcutsModal.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupShortcutsModal.vue) | The shortcuts list |
| [`K/useMockupPdfExport.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPdfExport.ts) | PDF export |
| [`C/MockupCustomerExportModal.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCustomerExportModal.vue), [`K/useMockupCustomerExport.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupCustomerExport.ts) | Export for a customer, of every space or one: the pictures of the pages and of the versions sent before, put with the flows, the questions, the diagram and the viewer in one HTML file |
| [`C/MockupCustomerImportModal.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCustomerImportModal.vue), [`K/useMockupCustomerImport.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupCustomerImport.ts) | Import of a customer's comments and answers |
| [`K/useMockupViewerHandoff.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupViewerHandoff.ts) | Resolve, the prompts to copy and the hand-off to an agent |

The file a customer opens is not a page of the dashboard. [`B/customer-file/`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file) writes it: [`customerFileData.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerFileData.ts) names all it holds, [`customerHtml.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerHtml.ts) writes the HTML, and [`customerComments.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerComments.ts) writes and reads the code its comments and answers travel in, [`customerConversations.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerConversations.ts) picks the replies of the team the file may carry, and [`customerQuestions.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerQuestions.ts) the questions. [`customerPictures.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/customerPictures.ts) encodes each picture once, and each image sits in an element of its own that the viewer reads only once it shows it. Its interface is [`customer-file/viewer/`](packages/dms/frontend-vue/layers/dms-ui/app/build/customer-file/viewer), Vue render functions with a stylesheet of their own, which the Vite plugin [`customer-file-viewer.ts`](packages/dms/frontend-vue/build/customer-file-viewer.ts) bundles apart, behind the `virtual:dms-customer-file` module.

The workspace switcher is not in the top bar: [`C/MockupWorkspaceSwitcher.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupWorkspaceSwitcher.vue) draws in the frame's sidebar. Comment pins are [`K/useMockupPins.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupPins.ts) and [`C/MockupPinLayer.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupPinLayer.vue); [`K/useWorkbenchPins.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useWorkbenchPins.ts) says where they draw in each view: the page, the diagram, or each step of the flow shown that draws the page in the state a comment was pinned in. The Comments panel of the Diagram and Flows tabs is [`K/useMockupComments.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/block-preview/useMockupComments.ts) and [`C/MockupCommentsPanel.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCommentsPanel.vue); the conversation on a customer's comment, where the user sends a reply, is [`C/MockupCommentConversation.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/MockupCommentConversation.vue).

## Hooks the tests select

Each part marks its elements with `data-dms-mockup-*` attributes, set in the file that owns them. The Design system tab uses its own families: `data-dms-components-*`, `data-dms-component-*`, `data-dms-canvas-*`, `data-dms-design-*` and `data-dms-composition-*`. Inside a frame, the hooks are `data-dms-preview-*`.

| Part | `data-dms-mockup-` families | Set in |
| --- | --- | --- |
| Frames | `canvas`, `activation*`, `acknowledged`, `overview-preview`, `overview-slot`, `mode-view`, `viewer` | `MockupPagesMode`, `MockupOverviewSlot`, `MockupWorkbench` |
| Captures | `overview-capture`, `overview-placeholder`, `overview-stale`, `card-capture*`, `thumbnail-*` | `MockupOverviewFrameImage`, `MockupCards`, `MockupThumbnail` |
| Selection | `selection`, `item-selection`, `overlay`, `toolbar`, `drag-handle`, `drop-*`, `move-*`, `inline-text`, `layer*`, `overview-frame`, `overview-open`, `overview-spaces`, `overview-state*`, `page-pan`, `viewer-toolbar` | `MockupEditOverlay`, `MockupLayers`, `MockupOverview`, `MockupOverviewSpaces`, `MockupOverviewStates`, `MockupCanvasTools` |
| Inspectors | `inspector*`, `field`, `convert*`, `page-*`, `header-action*`, `database-inspector*` | `MockupInspector`, `MockupPageInspector`, `MockupPageStatePicker`, `MockupHeaderActions`, `MockupDatabaseTableInspector` |
| Top bar | `topbar`, `crumb`, `place`, `title*`, `search*`, `mode-switch`, `preview-toggle`, `build`, `build-menu`, `health*`, `more`, `history`, `export-pdf`, `customer-export*`, `customer-import*` | `MockupTopBar`, `MockupPlaceLink`, `MockupTitle`, `MockupSearch`, `MockupHealthPanel` |
| Flows | `flows`, `flow*` | The components of `C/flows/`, and `MockupOverview` for the pill's `data-dms-selection-flows` |
| Build page | `build-*` | The components of `C/build-page/` |
| Questions | `question*` | The components of `C/questions/` |
| Elsewhere | `pin-*`, `resolve-*`, `version-*`, `store-*`, `database-*`, `section-*`, `new-*`, `card*`, `workspace*` | The `Mockup*.vue` file of the same name |

A rename of a hook breaks the tests that select it: search `e2e/` and `packages/dms/frontend-vue/tests/` for it first. Some journeys build their selectors from parts, so search the prefix too.

## Tests and journeys

Vitest files under [`packages/dms/frontend-vue/tests`](packages/dms/frontend-vue/tests) mount the viewer with the helpers of [`helpers/mockup-runtime.ts`](packages/dms/frontend-vue/tests/helpers/mockup-runtime.ts). A journey is one entry of the `journeys` array a file of [`e2e/journeys`](e2e/journeys) exports, run in a browser against the playground by [`zz-journeys.spec.ts`](e2e/zz-journeys.spec.ts). [Test your module end to end](packages/dms/docs/09.shipping/03.end-to-end-tests.md) explains both.

| Part | Vitest | Browser |
| --- | --- | --- |
| Frames | `mockup-viewer-frame`, `preview-frame-hello`, `block-preview-layout`, `block-preview-embed` | [`mockup-page-frame.mjs`](e2e/journeys/mockup-page-frame.mjs), [`block-preview.mjs`](e2e/journeys/block-preview.mjs), [`mockup-frame-parity.spec.ts`](e2e/mockup-frame-parity.spec.ts) |
| Captures | `mockup-overview-captures`, `mockup-overview-persisted-captures`, `preview-frame-capture` | [`mockup-overview.mjs`](e2e/journeys/mockup-overview.mjs) |
| Selection | `mockup-edit-mode`, `mockup-item-selection`, `components-canvas`, `canvas-camera` | [`mockup-block-popover.spec.ts`](e2e/mockup-block-popover.spec.ts), [`components-mode.mjs`](e2e/journeys/components-mode.mjs), [`components-focus.mjs`](e2e/journeys/components-focus.mjs) |
| Inspectors | `mockup-inspector-title`, `design-inspector-controls`, `components-canvas-inspector`, `composition-inspector` | [`mockup-components.mjs`](e2e/journeys/mockup-components.mjs), [`mockup-design-radius.spec.ts`](e2e/mockup-design-radius.spec.ts) |
| Top bar | `mockup-topbar`, `mockup-topbar-back`, `studio-chrome`, `mockup-search`, `mockup-health`, `mockup-history-panel`, `mockup-customer-file` | [`mockup-customer-file.spec.ts`](e2e/mockup-customer-file.spec.ts), [`design-health.mjs`](e2e/journeys/design-health.mjs), [`components-search.mjs`](e2e/journeys/components-search.mjs) |
| Modes | `mockup-design-mode`, `mockup-route-mode`, `design-system-tab`, `mockup-flows`, `mockup-questions` | [`design-system.mjs`](e2e/journeys/design-system.mjs), [`mockup-single-mode-design.spec.ts`](e2e/mockup-single-mode-design.spec.ts) |

## From token JSON to the lint

A design system is a folder: `theme.json` and `tokens/design.resolver.json` with its token files. The DMS ships [`dms-default`](packages/dms-design/dms-default) and the [`presets`](packages/dms-design/presets); a project keeps `design/` and `design-systems/<name>/`. [The outputs](packages/dms-design/docs/outputs.md) and [the resolver](packages/dms-design/docs/resolver.md) document each step in full.

1. [`read-design.ts`](packages/dms-design/src/read-design.ts) reads a folder into a `DesignSource`. [`envelope.ts`](packages/dms-design/src/envelope.ts) checks `theme.json`, and [`components-schema.ts`](packages/dms-design/src/components-schema.ts) its `components`.
2. [`resolver-document.ts`](packages/dms-design/src/resolver-document.ts) and [`token-documents.ts`](packages/dms-design/src/token-documents.ts) turn the resolver and its token files into layers of tokens.
3. [`dms-default.ts`](packages/dms-design/src/dms-default.ts) returns the DMS default and the layer the DMS adds to every design: the formulas of [`dms-formulas.ts`](packages/dms-design/src/dms-formulas.ts), the text on fills of [`dms-on-colours.ts`](packages/dms-design/src/dms-on-colours.ts), the agents' descriptions of [`dms-public-formulas.ts`](packages/dms-design/src/dms-public-formulas.ts) and the choice tables of each `dms-<atom>.ts`.
4. [`compile.ts`](packages/dms-design/src/compile.ts) resolves the tokens once per color scheme and contrast, through [`resolve.ts`](packages/dms-design/src/resolve.ts), and returns a `CompiledDesign`: the CSS variables, the Tailwind theme (an `@theme reference` block), and from [`components-compile.ts`](packages/dms-design/src/components-compile.ts) the Nuxt UI `ui` config and the CSS rules of the atoms' settings.
5. In the Vue layer, the Vite plugin [`dms-design.ts`](packages/dms/frontend-vue/build/dms-design.ts) and [`dms-design-outputs.ts`](packages/dms/frontend-vue/build/dms-design-outputs.ts) write the stylesheet that [`main.css`](packages/dms/frontend-vue/layers/dms-layout/app/assets/css/main.css) imports at `/* @dms-design-tokens */`, and serve `virtual:dms-design`, which [`app.config.ts`](packages/dms/frontend-vue/layers/dms-layout/app/app.config.ts) reads for the `ui` config.
6. The `design-variables` script, [`design-variables.mjs`](packages/dms/frontend-vue/scripts/design-variables.mjs), compiles the DMS default and writes every variable it declares to [`design-variables.json`](packages/dms-eslint-plugin/src/design-variables.json) of the lint. The lint's rules, such as [`variables.mjs`](packages/dms-eslint-plugin/src/variables.mjs) for unknown variables, read that file, and its scales are written by hand in [`vocabulary.mjs`](packages/dms-eslint-plugin/src/vocabulary.mjs). [`check-design-system-vocabulary.mjs`](packages/dms/frontend-vue/scripts/check-design-system-vocabulary.mjs) fails the layer's lint when the two drift from the design.

On the server, [`engine/design.ts`](packages/dms/src/implementations/dms-builder/engine/design.ts) compiles a project's design for the `design_get` and `design_update` tools of [`mcp/tools/design.ts`](packages/dms/src/mcp/tools/design.ts).

## The files one atom touches

"Atom" names three lists. The atoms a design system tunes through `components` in `theme.json` are the closed list of [`components.ts`](packages/dms-design/src/components.ts). The raw controls that carry `data-dms-atom` are `ATOM_CONTROLS` in the lint's `vocabulary.mjs`. The atoms a composition draws are [`compositionAtoms.generated.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composition/compositionAtoms.generated.ts), a copy the `interface-copies` script makes. A new atom of the first list, or a new setting on one, touches these files:

| File | What changes |
| --- | --- |
| [`components.ts`](packages/dms-design/src/components.ts) | The name in `COMPONENT_ATOM_NAMES`, its entry in `COMPONENT_ATOMS`, its values in `SETTING_CHOICES` or `SETTING_STEPS` |
| [`components-schema.ts`](packages/dms-design/src/components-schema.ts) | Its entry in `componentsSchema` |
| [`choices.ts`](packages/dms-design/src/choices.ts), `dms-<atom>.ts`, [`dms-default.ts`](packages/dms-design/src/dms-default.ts) | The variables each named choice compiles to, and their place in `CHOICE_FORMULAS` |
| [`README.md`](packages/dms-design/README.md), [`docs`](packages/dms-design/docs), [`tests`](packages/dms-design/tests) | The package's atom table, the atom's page and its test |
| [`design-variables.json`](packages/dms-eslint-plugin/src/design-variables.json) | Regenerated: `pnpm --dir packages/dms/frontend-vue run design-variables` |
| The Vue component that reads the variables | Such as [`IconWell.vue`](packages/dms/frontend-vue/layers/dms-ui/app/components/icon-well/IconWell.vue) or [`chartAtom.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/composables/chart/chartAtom.ts) |
| [`T/designRegistry.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/designRegistry.ts), [`T/designComponents.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/designComponents.ts), [`T/designComposition.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/designComposition.ts), [`T/atomKey.ts`](packages/dms/frontend-vue/layers/dms-ui/app/build/utils/atomKey.ts) | The Design system tab: the atom's family and variants, its tuner entry, its card, its name |
| [`DesignAtomSample.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/DesignAtomSample.vue), [`AtomVariants.vue`](packages/dms/frontend-vue/layers/dms-ui/app/build/components/block-preview/design-system/components/AtomVariants.vue) | Its sample and its variant list on the card |
| [`ui-en-GB.json`](packages/dms/frontend-vue/layers/dms-ui/i18n/locales/ui-en-GB.json), [`ui-fr-FR.json`](packages/dms/frontend-vue/layers/dms-ui/i18n/locales/ui-fr-FR.json) | The `atom_*`, `card_*`, `choice_*` and `value_*` labels |
| [`design-input.ts`](packages/dms/src/implementations/dms-builder/engine/design-input.ts), [`design-choices.ts`](packages/dms/src/utils/design-context/design-choices.ts) | What `design_update` accepts and what the agents' context lists |
| [`2.theme-settings.md`](packages/dms/docs/05.design-system/2.theme-settings.md), [`SKILL.md`](packages/dms/skills/dms-mockup/SKILL.md) | The section of the atom for module authors, and the mockup skill |

A preset that sets the atom also changes its `theme.json` and adds a reference image under [`e2e/reference/baselines`](e2e/reference/baselines).
