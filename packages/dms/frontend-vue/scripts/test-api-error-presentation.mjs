import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { analyzeApiErrorScript } from "./check-api-error-presentation.mjs";

const rejected = [
  `try { await save() } catch (error) { toast.add({ title: t('save.failed'), color: 'error' }) }`,
  `save().catch(error => { toast.update(id, { color: 'error' }) })`,
  `save().then(done, error => { toast.add({ color: Color.error }) })`,
  `const notices = useToast(); try {} catch (error) { notices.add({ color: 'warning' }) }`,
  `const { add: notify } = useToast(); try {} catch (error) { notify({ color: FAILURE_COLOR }) }`,
  `const notices = useToast(); const alias = notices; try {} catch (error) { alias.update(id, payload) }`,
  `import { ERROR_COLOR } from './colors'; try {} catch (error) { toast.add({ color: ERROR_COLOR }) }`,
  `const payload = { color: 'error' }; try {} catch (error) { toast.add(payload) }`,
  `save().catch(error => { toast.add({ title: t('save.failed') }) })`,
  `function failed() { const notice = { color: 'error' }; toast.add(notice) } function copied() { const notice = { color: 'success' }; show(notice) }`,
  `function save() { const { add } = useToast(); try {} catch { add({ title }) } } function rows() { const { add } = useFieldArray(); add({}) }`,
  `const notice = { color: 'success' }; function show(notice) { try {} catch { toast.add(notice) } }`,
  `function save(ok) { if (ok) { var notice = { color: 'error' } } toast.add(notice) }`,
  `function failed() { const color = 'error'; toast.add({ title, color }) }`,
  "function failed() { toast.add({ title, color: `error` }) }",
  `const failed = () => { toast.add({ title }) }; save().catch(failed); load().catch(failed)`,
  `save().then(done, failed); function failed(error) { toast.add({ title }); retry().catch(failed) }`,
];
for (const source of rejected)
  assert.equal(
    analyzeApiErrorScript(source, "fixture.ts", ts).length,
    1,
    source,
  );

const allowed = [
  `try { await save(); toast.add({ color: 'success' }) } catch (error) { presentError(error, { fallbackKey: 'save.failed' }) }`,
  `try { await track() } catch {} finally { loading.value = false }`,
  `toast.add({ color: 'info', title: t('product.notice') })`,
  `save().catch(() => { toast.add({ color: 'success' }) })`,
  `function copied() { const notice = { color: 'success' }; toast.add(notice) } function failed() { const notice = { color: 'error' }; presentNotice(notice) }`,
  `function rows() { const { add } = useFieldArray(); try {} catch { add({ id: 1 }) } } function done() { const { add } = useToast(); add({ color: 'success' }) }`,
  `const { add } = useToast(); function rows(add) { try {} catch { add({ id: 1 }) } }`,
  `const done = () => { toast.add({ title }) }; save().then(done, (error) => presentError(error))`,
  `try {} catch { const color = 'success'; toast.add({ title, color }) }`,
];
for (const source of allowed)
  assert.equal(
    analyzeApiErrorScript(source, "fixture.ts", ts).length,
    0,
    source,
  );

assert.equal(
  analyzeApiErrorScript(
    `const label = <b>Don't save</b>; try {} catch { toast.add({ title }) }`,
    "Save.tsx",
    ts,
  ).length,
  1,
  "a .tsx file parsed as TypeScript without JSX loses the code after its markup",
);

const linkRoot = mkdtempSync(join(tmpdir(), "dms-api-error-cli-"));
const appRoot = mkdtempSync(
  fileURLToPath(new URL("../.api-error-cli-", import.meta.url)),
);
try {
  const scripts = join(linkRoot, "scripts");
  symlinkSync(fileURLToPath(new URL(".", import.meta.url)), scripts, "dir");
  writeFileSync(join(appRoot, "package.json"), "{}");
  mkdirSync(join(appRoot, "app"));
  writeFileSync(
    join(appRoot, "app", "manual.ts"),
    `export function useSave() { try {} catch (error) { toast.add({ title: t(dynamic), color: 'error' }); } }`,
  );
  const checker = spawnSync(
    process.execPath,
    [join(scripts, "check-api-error-presentation.mjs"), join(appRoot, "app")],
    { encoding: "utf8" },
  );
  assert.equal(checker.status, 1, "checker fails through a symlinked path");
  assert.match(checker.stderr, /manual\.ts:1: Use useApiErrorPresenter/);
} finally {
  rmSync(linkRoot, { recursive: true, force: true });
  rmSync(appRoot, { recursive: true, force: true });
}
console.log("PASS API error invariant fixtures");
