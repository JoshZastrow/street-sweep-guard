// Scriptable • Street Sweep Guard
const snapshotURL = "DEPLOY_URL";
const days = ["Sun", "Mon", "Tues", "Wed", "Thu", "Fri", "Sat"];
const marker = "pahkthecah/v1/park",
  testMarker = "pahkthecah/v1/test";
const review = (reason) => ({ status: "review", reason });
const hour = 3600000;

function validate(data) {
  if (
    data?.type !== "FeatureCollection" ||
    !data.features?.length ||
    !Number.isFinite(Date.parse(data.fetchedAt))
  )
    throw Error("Invalid snapshot. Run setup.");
  const ids = new Set();
  let mapped = 0;
  for (const f of data.features) {
    const p = f.properties;
    if (
      f.type !== "Feature" ||
      !p?.cnn ||
      !p.corridor ||
      !p.blocksweepid ||
      ids.has(String(p.blocksweepid)) ||
      !["L", "R"].includes(p.cnnrightleft) ||
      !(days.includes(p.weekday) || p.weekday === "Holiday") ||
      ![p.fromhour, p.tohour].every((x) =>
        /^(?:[0-9]|1[0-9]|2[0-3])$/.test(x),
      ) ||
      +p.fromhour === +p.tohour ||
      !["holidays", "week1", "week2", "week3", "week4", "week5"].every((k) =>
        /^[01]$/.test(p[k]),
      )
    )
      throw Error("Invalid sweep rule. Check snapshot.");
    ids.add(String(p.blocksweepid));
    if (f.geometry === null) continue;
    const lines = linesOf(f.geometry);
    if (
      !lines.length ||
      !lines.every(
        (l) =>
          l.length >= 2 &&
          l.every(
            ([x, y]) =>
              Number.isFinite(x) &&
              Number.isFinite(y) &&
              Math.abs(x) <= 180 &&
              Math.abs(y) <= 90,
          ),
      )
    )
      throw Error("Invalid geometry");
    mapped++;
  }
  if (!mapped || (data.rows != null && data.rows !== ids.size))
    throw Error("Incomplete coverage");
  return mapped;
}
function linesOf(g) {
  if (g.type === "LineString") return [g.coordinates];
  if (g.type === "MultiLineString") return g.coordinates;
  throw Error("Unknown geometry");
}

function matchCurb({ latitude, longitude, accuracyMeters: a }, data) {
  const unsure = { confirmed: false };
  if (![latitude, longitude, a].every(Number.isFinite) || a <= 0 || a > 8)
    return unsure;
  const hits = new Map();
  for (const f of data.features) {
    if (!f.geometry) continue;
    const id = f.properties.cnn;
    for (const line of linesOf(f.geometry)) {
      for (let i = 1; i < line.length; i++) {
        const [x0, y0] = line[i - 1],
          [x1, y1] = line[i];
        const x = (longitude - x0) * 88000,
          y = (latitude - y0) * 111200;
        const dx = (x1 - x0) * 88000,
          dy = (y1 - y0) * 111200,
          len = Math.hypot(dx, dy);
        if (!len) continue;
        const t = (x * dx + y * dy) / len;
        const cross = (dx * y - dy * x) / len;
        const d = Math.hypot(cross, Math.max(0, -t, t - len));
        if (d <= 35 && d < (hits.get(id)?.d ?? Infinity))
          hits.set(id, {
            id,
            d,
            dx,
            dy,
            cross,
            edge:
              (i === 1 && t < 10 + a) ||
              (i === line.length - 1 && len - t < 10 + a),
          });
      }
    }
  }
  const [h, b] = [...hits.values()].sort((u, v) => u.d - v.d);
  if (
    !h ||
    h.edge ||
    h.d > 17 ||
    Math.abs(h.cross) <= a + 1 ||
    (b && b.d - h.d <= 2 * a + 5)
  )
    return unsure;
  const side = h.cross > 0 ? "L" : "R";
  const rules = data.features
    .filter(
      (f) => f.properties.cnn === h.id && f.properties.cnnrightleft === side,
    )
    .map((f) => f.properties);
  if (!rules.length) return unsure;
  for (const p of rules) {
    const s = p.blockside || "";
    const east = Number(s.includes("East")) - Number(s.includes("West"));
    const north = Number(s.includes("North")) - Number(s.includes("South"));
    if ((north * h.dx - east * h.dy) * Math.sign(h.cross) <= 0) return unsure;
  }
  return {
    confirmed: true,
    curbId: h.id + "-" + side,
    label: rules[0].corridor + " · " + rules[0].blockside,
    rules,
  };
}

// Local calendar arithmetic preserves SF wall hours across DST boundaries.
function nextSweep(curb, now) {
  if (curb.confirmed && curb.noRules === true && !curb.rules.length)
    return { status: "none" };
  let best;
  for (let offset = -1; offset <= 70; offset++) {
    const at = (h, extra = 0) =>
      new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset + extra,
        h,
      );
    const day = at(12);
    for (const p of curb.rules) {
      if (
        p.weekday !== days[day.getDay()] ||
        +p["week" + Math.ceil(day.getDate() / 7)] !== 1
      )
        continue;
      const start = at(+p.fromhour),
        end = at(+p.tohour, Number(+p.tohour < +p.fromhour));
      if (end <= now) continue;
      if (!best || start < best) best = start;
    }
  }
  if (!best) return { status: "unknown" };
  return {
    status: "scheduled",
    moveBy: best.toISOString(),
    remindAt: new Date(best - hour).toISOString(),
    urgent: best - hour <= now,
  };
}

async function reconcileReminder(old, location, curb, sweep, data, io) {
  const items = [...(await io.list())];
  const keep = items.find((r) => r.identifier === old?.reminderId) || items[0];
  const clear = sweep.status === "none";
  let id = null,
    status = "cleared";
  if (!clear) {
    const title =
      "Move car · " +
      curb.label +
      " · " +
      new Date(sweep.moveBy).toLocaleString();
    const same =
      old?.curbId === curb.curbId &&
      old.moveBy === sweep.moveBy &&
      keep?.title === title &&
      keep.dueDateIncludesTime &&
      +keep.dueDate === Date.parse(sweep.remindAt);
    id = same
      ? keep.identifier
      : await io.save(keep, title, new Date(sweep.remindAt));
    status = same ? "unchanged" : "armed";
  }
  for (const r of items) if (clear || r !== keep) await r.remove();
  io.commit({
    curbId: curb.curbId,
    location,
    moveBy: sweep.moveBy ?? null,
    reminderId: id,
    dataFetchedAt: data.fetchedAt,
    revision: (old?.revision || 0) + 1,
  });
  return clear ? { status } : { ...sweep, status, curb: curb.label };
}
async function onPark(io = phone()) {
  try {
    const data = io.data();
    validate(data);
    const old = io.state();
    const location = await io.locate();
    const curb = matchCurb(location, data);
    if (!curb.confirmed)
      return review("GPS or curb coverage uncertain. Check signs.");
    const now = io.now();
    if (
      Intl.DateTimeFormat().resolvedOptions().timeZone !== "America/Los_Angeles"
    )
      return review("Set device time zone to San Francisco.");
    const sweep = nextSweep(curb, now);
    if (sweep.status === "unknown")
      return review("No verified schedule. Check signs.");
    return await reconcileReminder(old, location, curb, sweep, data, io);
  } catch (e) {
    return review(String(e));
  }
}

function phone() {
  const fm = FileManager.local();
  const path = (name) => fm.joinPath(fm.documentsDirectory(), name);
  const cache = path("sf-sweeping.geojson"),
    state = path("parking-state.json");
  const calendar = () =>
    Calendar.findOrCreateForReminders("Street Sweep Guard");
  const paused = path("street-sweep-guard.paused");
  async function managed(all = false) {
    const calendars = (await Calendar.forReminders()).filter((c) =>
      ["Street Sweep Guard", "SF Parking Reminder"].includes(c.title),
    );
    if (!calendars.length) return [];
    const rows = all
      ? await Reminder.all(calendars)
      : await Reminder.allIncomplete(calendars);
    return rows.filter((r) => [marker, testMarker].includes(r.notes));
  }
  async function save(r, title, date, notes = marker) {
    if (!r) {
      r = new Reminder();
      r.calendar = await calendar();
    }
    if (r.calendar?.title === "SF Parking Reminder")
      r.calendar = await calendar();
    r.notes = notes;
    r.title = title;
    r.dueDateIncludesTime = true;
    r.dueDate = date;
    await r.save();
    return r.identifier;
  }
  return {
    fm,
    path,
    cache,
    calendar,
    save,
    data() {
      if (!fm.fileExists(cache)) throw Error("Run setup first");
      return JSON.parse(fm.readString(cache));
    },
    state: () =>
      fm.fileExists(state) ? JSON.parse(fm.readString(state)) : null,
    commit: (s) => fm.writeString(state, JSON.stringify(s)),
    now: () => new Date(),
    async locate() {
      Location.setAccuracyToBest();
      const l = await Location.current();
      return {
        latitude: l.latitude,
        longitude: l.longitude,
        accuracyMeters: l.horizontalAccuracy,
        observedAt: new Date().toISOString(),
      };
    },
    list: async () => (await managed()).filter((r) => r.notes === marker),
    paused: () => fm.fileExists(paused),
    async cancel(includeTest = false) {
      for (const r of await managed())
        if (includeTest || r.notes === marker) await r.remove();
      if (fm.fileExists(state)) fm.remove(state);
      return {
        status:
          "Parking reminder canceled. The next verified park can set a new one.",
      };
    },
    async pause() {
      fm.writeString(paused, "paused");
      try {
        await this.cancel(true);
      } catch (e) {
        return review(
          "Paused. Check Reminders for alerts that could not be removed. " + e,
        );
      }
      return { status: "Paused. Pending parking and test reminders removed." };
    },
    resume() {
      if (this.paused()) fm.remove(paused);
      return {
        status:
          "Ready for the next parking update. Use Park now if already parked.",
      };
    },
    async status() {
      const rows = await managed();
      const alerts = rows.map(
        (r) =>
          r.title +
          " · Alert " +
          (r.dueDate?.toLocaleString() || "time unknown"),
      );
      return {
        status: [
          this.paused()
            ? "Paused"
            : fm.fileExists(cache)
              ? "Street data saved"
              : "Setup needed",
          ...alerts,
          alerts.length ? "" : "No pending reminder",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    },
    async setup() {
      let valid = false;
      try {
        validate(this.data());
        valid = true;
      } catch {}
      if (!valid) {
        let data;
        if (snapshotURL.startsWith("https://"))
          data = await new Request(snapshotURL).loadJSON();
        else {
          const [file] = await DocumentPicker.open(["public.item"]);
          data = JSON.parse(fm.readString(file));
        }
        validate(data);
        data.installedAt = new Date().toISOString();
        fm.writeString(cache, JSON.stringify(data));
      }
      await this.locate();
      const items = await managed();
      const testTime = new Date(Date.now() + 120000);
      await save(
        items.find((r) => r.notes === testMarker),
        "TEST · Street Sweep Guard",
        testTime,
        testMarker,
      );
      return {
        status:
          "Test scheduled for " +
          testTime.toLocaleTimeString() +
          ". Check Reminders. This does not verify CarPlay.",
      };
    },
    async uninstall() {
      for (const r of await managed(true))
        if ([marker, testMarker].includes(r.notes)) await r.remove();
      for (const f of [cache, state, paused, path("guard-ready-v2")])
        if (fm.fileExists(f)) fm.remove(f);
      return { status: "Removed parking data and owned reminders" };
    },
  };
}

// A single Hayes Street block lets people preview the script before setup.
function previewData() {
  return {
    type: "FeatureCollection",
    fetchedAt: "2026-12-21T03:32:07.536Z",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.422978149539, 37.776883526732],
            [-122.424513700037, 37.77668755581],
          ],
        },
        properties: {
          corridor: "Hayes St",
          week3: "1",
          week5: "1",
          cnnrightleft: "R",
          cnn: "6816000",
          week2: "1",
          holidays: "0",
          fullname: "Tuesday",
          blockside: "North",
          week1: "1",
          fromhour: "8",
          weekday: "Tues",
          tohour: "10",
          blocksweepid: "1608040",
          week4: "1",
          limits: "Gough St  -  Octavia St",
        },
      },
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.422978149539, 37.776883526732],
            [-122.424513700037, 37.77668755581],
          ],
        },
        properties: {
          corridor: "Hayes St",
          week3: "1",
          week5: "1",
          cnnrightleft: "R",
          cnn: "6816000",
          week2: "1",
          holidays: "0",
          fullname: "Thursday",
          blockside: "North",
          week1: "1",
          fromhour: "8",
          weekday: "Thu",
          tohour: "10",
          blocksweepid: "1608044",
          week4: "1",
          limits: "Gough St  -  Octavia St",
        },
      },
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.422978149539, 37.776883526732],
            [-122.424513700037, 37.77668755581],
          ],
        },
        properties: {
          corridor: "Hayes St",
          week3: "1",
          week5: "1",
          cnnrightleft: "L",
          cnn: "6816000",
          week2: "1",
          holidays: "0",
          fullname: "Wednesday",
          blockside: "South",
          week1: "1",
          fromhour: "8",
          weekday: "Wed",
          tohour: "10",
          blocksweepid: "1608995",
          week4: "1",
          limits: "Gough St  -  Octavia St",
        },
      },
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: [
            [-122.422978149539, 37.776883526732],
            [-122.424513700037, 37.77668755581],
          ],
        },
        properties: {
          corridor: "Hayes St",
          week3: "1",
          week5: "1",
          cnnrightleft: "L",
          cnn: "6816000",
          week2: "1",
          holidays: "0",
          fullname: "Friday",
          blockside: "South",
          week1: "1",
          fromhour: "8",
          weekday: "Fri",
          tohour: "10",
          blocksweepid: "1608999",
          week4: "1",
          limits: "Gough St  -  Octavia St",
        },
      },
    ],
  };
}

async function run(backgroundPark = false) {
  const io = phone(),
    { fm, path } = io;
  let mode = backgroundPark ? "park" : String(args.shortcutParameter || "park");
  if (!backgroundPark && config.runsInApp && !args.shortcutParameter) {
    const menu = new Alert();
    menu.title = "Street Sweep Guard";
    const actions = [
      ["status", "Check status"],
      [
        io.paused() ? "resume" : "pause",
        io.paused() ? "Resume" : "Pause and clear alerts",
      ],
      ["cancel", "Cancel parking reminder"],
      ["mock", "Mock disconnect"],
      ["uninstall", "Remove parking data"],
    ];
    if (!io.paused())
      actions.unshift(["setup", "Setup / test"], ["park", "Park now"]);
    for (const [, label] of actions) menu.addAction(label);
    menu.addCancelAction("Close");
    mode = actions[await menu.presentSheet()]?.[0];
    if (!mode) return;
    const prompts = {
      pause:
        "Stop parking updates and remove pending parking and test reminders? Your street data stays on this phone.",
      cancel:
        "Remove the current parking reminder? The next verified parking event can create another.",
      uninstall:
        "Remove saved data and all Street Sweep Guard reminders? Delete the CarPlay automation separately.",
    };
    if (prompts[mode]) {
      const confirm = new Alert();
      confirm.title = actions.find((a) => a[0] === mode)[1];
      confirm.message = prompts[mode];
      confirm.addDestructiveAction(confirm.title);
      confirm.addCancelAction("Go back");
      if ((await confirm.presentAlert()) !== 0) return;
    }
  } else if (!["park", "mock", "setup", "status"].includes(mode)) return;
  const lock = path("parking-run.lock");
  let result,
    owned = false;
  try {
    if (fm.fileExists(lock) && Date.now() - fm.modificationDate(lock) < 120000)
      throw Error("Parking update in progress. Retry manually.");
    fm.writeString(lock, "busy");
    owned = true;
    if (io.paused() && ["park", "setup"].includes(mode))
      result = { status: "Paused" };
    else if (["status", "cancel", "resume", "pause", "setup"].includes(mode))
      result = await io[mode]();
    else if (mode === "uninstall") result = await io.uninstall();
    else if (mode === "mock")
      result = await onPark({
        ...io,
        data: previewData,
        state: () => null,
        locate: () => ({
          latitude: 37.77685,
          longitude: -122.423746,
          accuracyMeters: 2,
        }),
        list: () => [],
        save: () => "mock",
        commit: () => {},
      });
    else if (mode === "park") result = await onPark(io);
    else throw Error("Unknown mode");
  } catch (e) {
    result = review(String(e));
  } finally {
    if (owned) fm.remove(lock);
  }
  const message =
    (mode === "mock" ? "SIMULATION · " : "") +
    (result.reason ||
      [
        result.status,
        result.curb,
        result.remindAt &&
          "Alert " + new Date(result.remindAt).toLocaleString(),
        result.moveBy && "Cleaning " + new Date(result.moveBy).toLocaleString(),
      ]
        .filter(Boolean)
        .join(" · "));
  if (!backgroundPark && config.runsInApp) {
    const alert = new Alert();
    alert.title =
      mode === "mock"
        ? "Simulation"
        : result.urgent
          ? "Move car now"
          : "Street Sweep Guard";
    alert.message = message;
    alert.addAction("Done");
    await alert.presentAlert();
  } else if (
    mode !== "mock" &&
    (result.status === "review" || result.urgent || mode !== "park")
  ) {
    const n = new Notification();
    n.title =
      result.urgent && mode === "park" ? "Move car now" : "Street Sweep Guard";
    n.body = message;
    await n.schedule();
  }
  if (!backgroundPark) Script.setShortcutOutput(message);
}
await run();
Script.complete();
