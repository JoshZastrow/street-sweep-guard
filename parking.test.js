const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  mock,
  onPark,
  nextSweep,
  data,
  validate,
  matchCurb,
} = require("./harness.cjs");
const snapshot = data();
test("real Hayes block, duplicate, jitter and opposite curb", async () => {
  const park = mock();
  for (const [args, status, id] of [
    [[], "armed", "R"],
    [[], "unchanged", "R"],
    [[37.77678, 15], "review", "R"],
    [[37.77672], "armed", "L"],
  ]) {
    const r = await park(...args);
    assert.equal(r.status, status);
    assert.equal(r.active, 1);
    assert.equal(r.retained, "6816000-" + id);
  }
  assert.equal(
    matchCurb(
      { latitude: 37.7769, longitude: -122.42298, accuracyMeters: 2 },
      snapshot,
    ).confirmed,
    false,
  );
});
const rule = {
  weekday: "Mon",
  week1: 1,
  week3: 1,
  fromhour: 8,
  tohour: 10,
  holidays: 0,
};
const sweep = (now, ...rules) => nextSweep({ rules }, new Date(now));
test("first/third and year rollover, holidays, active and near", () => {
  assert.equal(
    sweep("2026-12-22T12:00", rule).moveBy,
    "2027-01-04T16:00:00.000Z",
  );
  assert.equal(
    sweep("2027-01-05T09:00", rule).moveBy,
    "2027-01-18T16:00:00.000Z",
  );
  for (const t of ["07:30", "09:00"])
    assert.ok(sweep("2027-01-18T" + t, rule).urgent);
  assert.equal(
    sweep("2027-01-05T09:00", { weekday: "Holiday" }).status,
    "unknown",
  );
});
test("overnight, multiple rules and spring/fall DST", () => {
  assert.ok(
    sweep("2027-01-05T01:00", { ...rule, fromhour: 23, tohour: 2 }).urgent,
  );
  assert.equal(
    sweep("2026-03-07T12:00", rule, {
      ...rule,
      weekday: "Sun",
      week2: 1,
      fromhour: 3,
    }).remindAt,
    "2026-03-08T09:00:00.000Z",
  );
  assert.equal(
    sweep("2026-10-31T12:00", { ...rule, weekday: "Sun" }).moveBy,
    "2026-11-01T16:00:00.000Z",
  );
});
test("missing cache, denied location, failed save preserve state", async () => {
  let writes = 0;
  const io = {
    data: () => snapshot,
    state: () => null,
    commit: () => writes++,
    list: () => [],
    save() {
      throw Error("denied");
    },
    now: () => new Date(),
    locate: () => ({
      latitude: 37.77685,
      longitude: -122.423746,
      accuracyMeters: 2,
    }),
  };
  for (const overrides of [
    {},
    { data: () => null },
    {
      locate() {
        throw Error("denied");
      },
    },
  ])
    assert.equal((await onPark({ ...io, ...overrides })).status, "review");
  assert.equal(writes, 0);
});
test("snapshot integrity and offline builder cache, failed replacement", async (t) => {
  const fs = require("node:fs"),
    { pullDataOnce } = await import("./pull-data.mjs");
  assert.ok(validate(snapshot) > 0);
  const dir = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "pahk-"),
  );
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const output = dir + "/snapshot";
  let pages = 0;
  const fetched = await pullDataOnce({
    output,
    pageSize: 1,
    fetchImpl: async () => ({
      ok: true,
      json: () => ({
        type: "FeatureCollection",
        features: snapshot.features
          .slice(pages, pages++ + 1)
          .filter(() => pages <= 2),
      }),
    }),
  });
  assert.equal(fetched.rows, 2);
  const fail = async () => {
    throw Error("offline");
  };
  assert.ok((await pullDataOnce({ output, fetchImpl: fail })).cached);
  await assert.rejects(pullDataOnce({ output, force: true, fetchImpl: fail }));
  assert.equal((await pullDataOnce({ output, fetchImpl: fail })).rows, 2);
});

test("Scriptable entry runs offline, repairs duplicates and preserves unrelated items", async () => {
  const fs = require("node:fs");
  const files = new Map([["sf-sweeping.geojson", JSON.stringify(snapshot)]]);
  const fm = {
    documentsDirectory: () => "",
    joinPath: (_, name) => name,
    fileExists: (k) => files.has(k),
    readString: (k) => files.get(k),
    writeString: (k, v) => files.set(k, v),
    remove: (k) => files.delete(k),
  };
  const other = { notes: "shopping" };
  const items = new Set([other]);
  class Reminder {
    static allIncomplete() {
      return [...items];
    }
    save() {
      this.identifier ??= String(items.size);
      items.add(this);
    }
    remove() {
      items.delete(this);
    }
  }
  const context = {
    FileManager: { local: () => fm },
    Reminder,
    Calendar: {
      forReminders: () => [
        { title: "Street Sweep Guard" },
        { title: "SF Parking Reminder" },
      ],
      findOrCreateForReminders: () => ({ title: "Street Sweep Guard" }),
    },
    Location: {
      setAccuracyToBest() {},
      current: () => ({
        latitude: 37.77685,
        longitude: -122.423746,
        horizontalAccuracy: 2,
      }),
    },
    config: { runsInApp: false },
    args: { shortcutParameter: "park" },
    Script: { setShortcutOutput: (v) => (context.output = v), complete() {} },
    Notification: class {
      schedule() {}
    },
  };
  const inputs = Object.values(context);
  const execute = new (async () => {}).constructor(
    ...Object.keys(context),
    fs.readFileSync(__dirname + "/parking.js", "utf8"),
  );
  const run = () => execute(...inputs);
  await run();
  assert.match(context.output, /^armed/);
  const live = [...items][1];
  Object.assign(new Reminder(), { notes: live.notes }).save();
  await run();
  assert.match(context.output, /^unchanged/);
  assert.deepEqual([...items], [other, live]);
  const state = files.get("parking-state.json");
  context.args.shortcutParameter = "mock";
  await run();
  assert.match(context.output, /SIMULATION/);
  assert.equal(files.get("parking-state.json"), state);
  assert.deepEqual([...items], [other, live]);
});

test("cancel, pause, resume and removal respect ownership and avoid GPS while paused", async () => {
  const fs = require("node:fs");
  const files = new Map([["sf-sweeping.geojson", JSON.stringify(snapshot)]]);
  const fm = {
    documentsDirectory: () => "",
    joinPath: (_, n) => n,
    fileExists: (n) => files.has(n),
    remove: (n) => files.delete(n),
    writeString: (n, v) => files.set(n, v),
    readString: (n) => files.get(n),
  };
  let gps = 0,
    output,
    choice,
    approve = true;
  const items = new Set();
  class Reminder {
    static all() {
      return [...items];
    }
    static allIncomplete() {
      return [...items].filter((r) => !r.completed);
    }
    save() {
      this.identifier ??= String(items.size);
      items.add(this);
    }
    remove() {
      items.delete(this);
    }
  }
  const other = Object.assign(new Reminder(), { notes: "personal" });
  other.save();
  const legacy = Object.assign(new Reminder(), {
    notes: "pahkthecah/v1/park",
    calendar: { title: "SF Parking Reminder" },
  });
  legacy.save();
  class Alert {
    labels = [];
    addAction(l) {
      this.labels.push(l);
    }
    addDestructiveAction() {}
    addCancelAction() {}
    presentSheet() {
      assert.ok(this.labels.includes(choice));
      return this.labels.indexOf(choice);
    }
    presentAlert() {
      return approve ? 0 : -1;
    }
  }
  const ctx = {
    FileManager: { local: () => fm },
    Reminder,
    Calendar: {
      forReminders: () => [
        { title: "SF Parking Reminder" },
        { title: "Street Sweep Guard" },
      ],
      findOrCreateForReminders: (title) => ({ title }),
    },
    Alert,
    Location: {
      setAccuracyToBest() {},
      current() {
        gps++;
        return {
          latitude: 37.77685,
          longitude: -122.423746,
          horizontalAccuracy: 2,
        };
      },
    },
    config: {},
    args: {},
    Script: { setShortcutOutput: (v) => (output = v), complete() {} },
  };
  const execute = new (async () => {}).constructor(
    ...Object.keys(ctx),
    fs.readFileSync(__dirname + "/parking.js", "utf8"),
  );
  async function run(label) {
    choice = label;
    ctx.config.runsInApp = !!label;
    ctx.args.shortcutParameter = label ? null : "park";
    await execute(...Object.values(ctx));
  }
  const cache = files.get("sf-sweeping.geojson");
  files.clear();
  await run("Mock disconnect");
  assert.match(output, /Hayes/);
  assert.equal(gps, 0);
  assert.equal(items.size, 2);
  files.set("sf-sweeping.geojson", cache);
  await run("Setup / test");
  assert.equal(items.size, 3);
  approve = false;
  await run("Cancel parking reminder");
  assert.ok(items.has(legacy));
  approve = true;
  await run("Cancel parking reminder");
  assert.equal(items.size, 2);
  assert.ok(!items.has(legacy));
  await run();
  assert.equal(items.size, 3);
  await run("Check status");
  assert.match(output, /Hayes/);
  await run("Pause and clear alerts");
  assert.deepEqual([...items], [other]);
  const before = gps;
  await run();
  assert.equal(gps, before);
  assert.equal(output, "Paused");
  await run("Resume");
  assert.equal(items.size, 1);
  await run();
  assert.equal(items.size, 2);
  await run("Remove parking data");
  assert.deepEqual([...items], [other]);
  assert.equal(files.size, 0);
});
