import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfigText } from "./VersionDetails";
import {
  planRollback,
  validateVersion,
  releaseConfig,
  versionLabel,
  versionFile,
} from "./versions";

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

const initial = {
  version: "0.0.0",
  mode: "release" as const,
  migrationSQL: "",
  seedSQL: null,
};

test("the initial row is excluded from migration counts in both layouts", () => {
  const legacy = { ...initial, version: "default" };
  equal(versionLabel(initial, 0), "Default");
  equal(versionFile(initial, "metadata.sqlite3"), "versions/0.0.0.sqlite3");
  equal(versionLabel(legacy, 0), "Default");
  equal(versionFile(legacy, "release.sqlite3"), "default.sqlite3");
  const oldMigration = { ...initial, migrationSQL: "SELECT 1;" };
  equal(versionLabel(oldMigration, 1), "Release");
  equal(versionFile(oldMigration, "release.sqlite3"), "0.0.0.sqlite3");
  equal(releaseConfig(initial), undefined);
  equal(releaseConfig(legacy), undefined);
});

test("preview paths follow the selected entry and reject invalid path segments", () => {
  const release = { ...initial, version: "1.1.0" };
  const dev = { ...release, version: "1.2.0", mode: "dev" as const };
  equal(versionLabel(dev, 2), "Dev");
  equal(versionFile(dev, "metadata.sqlite3"), "versions/1.2.0.dev.sqlite3");
  equal(versionFile(dev, "release.sqlite3"), "1.2.0.dev.sqlite3");
  equal(versionFile(release, "metadata.sqlite3"), "versions/1.1.0.sqlite3");
  equal(versionFile(release, "release.sqlite3"), "1.1.0.sqlite3");
  for (const version of [
    "default",
    "../other/1.0.0",
    "1.0.0.dev",
    "1.0.0.sqlite3",
  ]) {
    equal(versionFile({ ...release, version }, "metadata.sqlite3"), undefined);
  }
});

test("copyable config retains original migration and seed text, excluding mode and absent seeds", () => {
  const config = {
    version: "1.2.0",
    migrationSQL:
      "  -- keep comments\r\n ALTER TABLE books ADD COLUMN stock INTEGER;\n",
    seedSQL: "UPDATE books SET stock = 1;\n",
  };
  const dev = { ...config, mode: "dev" as const };
  equal(releaseConfig(dev), JSON.stringify(config, null, 2));
  const { version, migrationSQL } = config;
  equal(
    releaseConfig({ ...dev, seedSQL: null }),
    JSON.stringify({ version, migrationSQL }, null, 2),
  );
  equal(releaseConfig({ ...dev, migrationSQL: "" }), undefined);
});

test("Config colors keys and escaped SQL without changing the JSON text", () => {
  const text = releaseConfig({
    ...initial,
    version: "1.2.0",
    migrationSQL: 'CREATE TABLE "中文" (id INTEGER);\r\n',
    seedSQL: `SELECT '{"key": "<script>\\path"}';`,
  });
  ok(text);
  const html = renderToStaticMarkup(createElement(ConfigText, { text }));
  equal(html.match(/class="json-key"/g)?.length, 3);
  equal(html.match(/class="json-string"/g)?.length, 3);
  equal(html.replace(/<\/?span[^>]*>/g, ""), renderToStaticMarkup(text));
});
