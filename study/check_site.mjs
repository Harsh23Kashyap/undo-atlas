import fs from "node:fs";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import {
  policies,
  plan,
  errorCost,
  caseCounts,
  reviewExport,
} from "../website/engine.mjs";
const index = JSON.parse(fs.readFileSync("website/data/index.json")),
  records = JSON.parse(fs.readFileSync("results/records.json")),
  cases = JSON.parse(fs.readFileSync("study/cohort.json"));
let plans = 0;
for (const meta of index.cases) {
  const bytes = fs.readFileSync("website/data/" + meta.id + ".json");
  assert.equal(
    crypto.createHash("sha256").update(bytes).digest("hex"),
    meta.sha256,
  );
  const bundle = JSON.parse(bytes);
  assert.deepEqual(
    bundle.case,
    cases.find((c) => c.id === meta.id),
  );
  for (const r of bundle.records) {
    const { pre_undo_operations, ...raw } = r;
    const original = records.find(
      (x) => x.case_id === r.case_id && x.policy === r.policy,
    );
    assert.deepEqual(raw, original);
    const normalized = structuredClone(r.operations);
    normalized[0].undone = false;
    assert.deepEqual(pre_undo_operations, normalized);
    for (const p of policies) {
      assert.deepEqual(
        plan(r, p),
        bundle.records.find((x) => x.policy === p).verdict,
      );
      plans++;
    }
    const altered = structuredClone(r);
    altered.oracle_safe = !r.oracle_safe;
    altered.family = "unknown";
    assert.deepEqual(plan(altered, r.policy), r.verdict);
    for (const tree of ["initial", "after_target", "pre_undo", "post_undo"])
      for (const value of Object.values(r[tree]))
        assert(Number.isSafeInteger(value.inode));
  }
  const counts = caseCounts(bundle.records);
  assert.deepEqual(
    reviewExport(bundle, "dependency", 2, "test", "case", counts, 10, 1)
      .selected_record,
    bundle.records.find((r) => r.policy === "dependency"),
  );
}
assert.equal(errorCost(index.summary.primary_tracked, 10, 1).delta, -144);
assert.equal(errorCost(index.summary.unsupported_writer_probe, 10, 1).delta, 0);
for (const v of [-1, NaN, Infinity, 1000001])
  assert.throws(() => errorCost(index.summary.primary_tracked, v, 1));
assert.throws(() => plan({}, "version"));
console.log(
  `128 public bundles and ${plans} cross-policy plans match all native verdicts; snapshots, exports, oracle isolation and costs checked.`,
);
