const assert = require("node:assert/strict"),
  fs = require("fs"),
  cp = require("child_process");
process.env.TZ = "America/Los_Angeles";
const read = (p) =>
  JSON.parse(
    cp.execFileSync("plutil", ["-convert", "json", "-o", "-", p], {
      maxBuffer: 8000000,
    }),
  );
const workflow = read(process.argv[2]);
const all = workflow.WFWorkflowActions;
const { checkRelease } = require("./preflight.cjs");
if (!process.argv.includes("--draft")) checkRelease(all);
assert.equal(all.length, 10);
require("./verify-versions.cjs")(all);
const actions = all.slice(3, 7).map((a) => a.WFWorkflowActionParameters);
assert.equal(
  workflow.WFWorkflowTriggers[0].WFTriggerSerializedParameters
    .WFCarPlayConnectionType,
  "disconnect",
);
assert.equal(
  workflow.WFWorkflowTriggers[0].WFTriggerIdentifier,
  "WFCarPlayConnectionTrigger",
);
assert.equal(actions.length, 4);
assert.equal(actions[1].WFInput.Variable.Value.OutputUUID, actions[0].UUID);
assert.equal(actions[0].OpenWhenRun, false);
assert.equal(actions[2].OpenWhenRun, true);
if (process.argv[3] && process.argv[3] !== "--draft") {
  const original = read(process.argv[3]);
  for (const i of [0, 2])
    assert.ok(
      actions[i].javaScript ===
        original.WFWorkflowActions[i + 3].WFWorkflowActionParameters.javaScript,
    );
}
const files = new Map(),
  items = new Set();
const fm = {
  isFileStoredIniCloud: () => false,
  documentsDirectory: () => "",
  joinPath: (_, f) => f,
  fileExists: (f) => files.has(f),
  writeString: (f, v) => files.set(f, v),
  readString: (f) => files.get(f),
  remove: (f) => files.delete(f),
};
let output, version;
const ctx = {
  config: {},
  Device: { systemVersion: () => version },
  args: {},
  FileManager: { local: () => fm },
  Script: { setShortcutOutput: (v) => (output = v), complete() {} },
  Alert: class {
    addAction() {}
    presentAlert() {}
  },
  Calendar: {
    forReminders: () => [{ title: "Street Sweep Guard" }],
    findOrCreateForReminders: (title) => ({ title }),
  },
  Location: {
    setAccuracyToBest() {},
    current: () => ({
      latitude: 37.77685,
      longitude: -122.423746,
      horizontalAccuracy: 2,
    }),
  },
  Reminder: class {
    static allIncomplete() {
      return [...items];
    }
    save() {
      items.add(this);
      this.identifier = String(items.size);
    }
  },
  Notification: class {
    schedule() {}
  },
};
async function run(i) {
  output = undefined;
  ctx.config.runsInApp = actions[i].OpenWhenRun;
  await new (async () => {}).constructor(
    ...Object.keys(ctx),
    actions[i].javaScript,
  )(...Object.values(ctx));
}
(async () => {
  for (version of ["26.3", "27.0"]) {
    files.clear();
    items.clear();
    await run(0);
    assert.equal(actions[1].WFCondition, 100);
    assert.equal(output, "INSTALL_GUARD");
    // A denied permission must leave the first-run branch available for retry.
    const locate = ctx.Location.current;
    ctx.Location.current = () => {
      throw new Error("Permission denied");
    };
    await run(2);
    assert.match(output, /Permission denied/);
    assert.equal(items.size, 0);
    await run(0);
    assert.equal(output, "INSTALL_GUARD");
    ctx.Location.current = locate;
    await run(2);
    assert.match(output, /Test scheduled/);
    assert.match(
      output,
      version === "26.3" ? /Add CarPlay/ : /turn on the CarPlay/,
    );
    assert.ok(
      files.get("sf-sweeping.geojson") ===
        fs.readFileSync("sf-sweeping.geojson", "utf8"),
    );
    await run(0);
    assert.equal(output, undefined);
    await run(0);
    assert.equal(output, undefined);
    assert.equal(items.size, 2);
    console.log(version, "setup, park and duplicate checks passed");
  }
})();
