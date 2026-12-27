import { deepEqual, equal, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import {
  clearLogs,
  logLimit,
  receiveLog,
  selectedLogs,
  selectTarget,
  setLogLimit,
} from "../../services/inspectionSession";
import { exportLogs } from "./exportLogs";

const target = {
  name: "app",
  instanceId: "a",
  documentId: "main",
  tabId: 1,
  frameId: 0,
};
const emit = (timestamp: number) =>
  receiveLog({
    ...target,
    type: "log-entry",
    level: "info",
    database: "app",
    timestamp,
    message: { sql: "SELECT ?", bind: [timestamp] },
  });
test("retention evicts in order, preserves paused snapshots and drops stale connections", () => {
  selectTarget(target);
  try {
    equal(logLimit(), 500);
    setLogLimit(100);
    for (let i = 0; i < 132; i++) {
      emit(i);
    }
    const paused = selectedLogs(target);
    strictEqual(selectedLogs(target), paused);
    equal(paused[0].timestamp, 32);
    emit(132);
    equal(paused[0].timestamp, 32);
    equal(selectedLogs(target)[0].timestamp, 33);
    setLogLimit(1000);
    for (let i = 133; i < 450; i++) {
      emit(i);
    }
    equal(selectedLogs(target).length, 417);
    setLogLimit(100);
    equal(selectedLogs(target)[0].timestamp, 350);
    setLogLimit(0);
    equal(logLimit(), 100);
    clearLogs(target);
    deepEqual(selectedLogs(target), []);
    emit(450);
    selectTarget({ ...target, instanceId: "b" });
    emit(451);
    deepEqual(selectedLogs({ ...target, instanceId: "b" }), []);
  } finally {
    selectTarget();
    setLogLimit(500);
  }
});

test("log export includes original structured data in view order without routing identifiers", async () => {
  selectTarget(target);
  try {
    for (let i = 0; i < 312; i++) {
      emit(i);
    }
    const selected = selectedLogs(target)
      .filter((e) => e.timestamp % 2 === 0)
      .reverse();
    const events = JSON.parse(await exportLogs(selected).text());
    equal(events.length, 156);
    deepEqual(events[0], {
      timestamp: 310,
      level: "info",
      database: "app",
      message: { sql: "SELECT ?", bind: [310] },
    });
    equal(events.at(-1).timestamp, 0);
    deepEqual(JSON.parse(await exportLogs([]).text()), []);
  } finally {
    selectTarget();
  }
});
