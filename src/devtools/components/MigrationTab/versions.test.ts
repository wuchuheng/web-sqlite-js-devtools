import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { planRollback, validateVersion } from "./versions";

test("development versions use ascending numeric release components", () => {
  for (const initial of ["default", "0.0.0"]) {
    ok(validateVersion("0.0.0", initial)?.includes("reserved"));
    equal(validateVersion("0.0.1", initial), undefined);
  }
  equal(validateVersion("1.10.0", "1.9.9"), undefined);
  for (const invalid of ["1.0", "1.0.00", "1.1.0-dev", "1.0.9", "1.0.8"]) {
    ok(validateVersion(invalid, "1.0.9"));
  }
});

test("rollback requires a target and keeps every formal release", () => {
  const base = {
    version: "default",
    mode: "release" as const,
    migrationSQL: "",
    seedSQL: null,
  };
  const milestone = { ...base, version: "1.0.0" };
  const first = { ...base, mode: "dev" as const, version: "1.0.1" };
  const second = { ...first, version: "1.0.2" };
  const history = [base, milestone, first, second];
  const plan = planRollback(history, milestone.version);
  deepStrictEqual(plan.targets, [first, milestone]);
  deepStrictEqual(plan.removed, [first.version, second.version]);
  deepStrictEqual(planRollback(history, first.version).removed, [
    second.version,
  ]);
  for (const invalid of ["", "default", "missing", second.version]) {
    deepStrictEqual(planRollback(history, invalid).removed, []);
  }
  deepStrictEqual(planRollback([base, milestone], "default").targets, []);
  deepStrictEqual(planRollback([base, first], "default").removed, [
    first.version,
  ]);
  const initial = { ...base, version: "0.0.0" };
  deepStrictEqual(planRollback([initial, first], "0.0.0"), {
    targets: [initial],
    removed: [first.version],
  });
});
