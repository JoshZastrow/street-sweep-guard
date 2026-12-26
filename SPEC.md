# SF Parking Reminder — MVP implementation specification

**Version:** 0.2 · December 20, 2026

## Goal

Automatically schedule a reminder to move the car before its next San Francisco street-cleaning window. When a reliable new parking event identifies a different curb, replace or cancel the previous reminder. If no change is observed, the existing reminder remains scheduled.

One iPhone, one vehicle, no server, no custom app, no database, no cron, and no automatic refresh.

## 1. Two components

| Component | Responsibility | Execution |
|---|---|---|
| Data builder | Download DataSF geometries and sweeping rules into one GeoJSON snapshot | Manually, once before distribution |
| Parking handler | Capture GPS, look up the curb and next restriction, reconcile the reminder, persist state | Each CarPlay disconnect or manual run |

Shortcuts and Scriptable provide the runtime; Apple Reminders provides the scheduler. They are platform dependencies, not additional services to implement.

### Repository

```
sf-parking-reminder/
  pull-data.mjs             # Manually run data builder
  sf-sweeping.geojson       # Generated snapshot, distributed as a static file
  parking.js                # One bundled Scriptable parking handler
  parking.test.js           # Fixture-based tests
  docs/
    index.html              # iCloud link, setup GIF and instructions
    setup.gif
```

## 2. Inputs and outputs

| Input | Source |
|---|---|
| Parking event | iOS CarPlay disconnect automation, or manual Shortcut |
| Latitude, longitude, horizontal accuracy | Scriptable Location.current() |
| Street geometry and sweeping rules | Local `sf-sweeping.geojson` |
| Previous parking/managed reminder state | Local `parking-state.json` |
| Current date and time | iPhone |
| Lead time | Constant: 60 minutes |

Output: one native timed Apple Reminder for the current verified curb's next cleaning window, or a diagnostic warning if the lookup is uncertain.

## 3. Data builder API

```typescript
type PullResult = {
  path: string;
  cached: boolean;
  rows: number;
  mapped: number;
};

pullDataOnce(options?: {
  output?: string;
  force?: boolean;
}): Promise<PullResult>
```

Source: https://data.sf.gov/resource/yhqp-riqs.geojson

The provided Node.js script fetches paginated GeoJSON, ordered by the unique block-sweep ID, validates the combined snapshot, and writes it to disk only after successful completion. The raw feature properties already carry the street name, centerline identifier, curb side, sweeping weekday, start/end hours, week-of-month flags, and holiday flag. Preserve these fields and the geometry rather than introduce a separate rules database. Reject invalid schema or missing coverage explicitly; verify actual field values and line-orientation semantics on real SF fixtures.

```bash
node pull-data.mjs
```

If the file already exists, reuse it with no network requests. To deliberately regenerate it, the maintainer may run `node pull-data.mjs --force`. Never invoke the builder from a timer, CI schedule, launch, or parking event. Do not implement cache TTLs, freshness jobs, or background refreshes.

Publish the snapshot as a static file alongside the onboarding page. The tester's first setup run downloads that fixed file to Scriptable local storage exactly once, then uses it offline. Optionally bundle it at installation if practical. Missing/invalid cache requires explicit setup; the parking handler must not fetch automatically.

Store the snapshot's download date for diagnostics, not refresh logic. Data may become stale when the city changes a schedule; posted signs and temporary rules override it. The dataset holiday flag may not capture every date-specific enforcement exception, so for beta use conservative reminders on uncertain holidays rather than suppression. If adding confirmed SFMTA holiday exceptions, include them in the same manually built snapshot/release; no runtime fetch.

## 4. Parking handler API

```typescript
type Location = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  observedAt: string;
};

type ParkingState = {
  curbId: string;
  location: Location;
  moveBy: string | null;
  reminderId: string | null;
  dataFetchedAt: string;
  revision: number;
};

type Result =
  | { status: "armed" | "unchanged"; moveBy: string; remindAt: string }
  | { status: "cleared" }
  | { status: "review"; reason: string };

onPark(): Promise<Result>
```

Keep all runtime code in `parking.js`. Small pure helpers are sufficient; no separate provider classes, managers, or interfaces are needed.

```javascript
async function onPark() {
  const data = loadCachedData();       // local JSON, no HTTP
  const old = loadParkingState();
  const location = await getLocation();

  const curb = matchCurb(location, data);
  if (!curb.confirmed) return warnAndKeepOldReminder(old);

  const sweep = nextSweep(curb, new Date(), data);
  if (sweep.status === "unknown") return warnAndKeepOldReminder(old);

  return reconcileReminder(old, location, curb, sweep);
}
```

### Core helpers

- `matchCurb(location, data)`: choose closest street segment and correct curb using geometry, curb labels, and GPS accuracy. Return confirmed or uncertain. Reject ambiguous intersections/curbs; verify coordinate direction against actual known city blockfaces. No need to implement an R-tree unless a simple linear scan fails performance testing.
- `nextSweep(curb, now, data)`: choose the earliest applicable restriction window using local SF time and weekday/week-of-month flags. Distinguish a confirmed absence of a rule from missing coverage. Handle overnight windows, DST, holidays, multiple rules and already-active cleaning. Lead time is 60 minutes; immediately warn if the cleaning window is active or the lead time already passed.
- `reconcileReminder(old, location, curb, sweep)`: create, edit, or cancel the dedicated owned Apple Reminder. Update local state only after the reminder operation succeeds. On failure, preserve/recover the prior reminder, surface a warning, and reconcile at the next run. Use an ownership marker in reminder notes to identify and repair duplicates; don't delete unrelated reminders.

### Reminder behavior

| Observation | Action |
|---|---|
| First reliable park | Create reminder |
| Same curb and window | Keep existing reminder; no duplicate |
| Reliably different curb | Replace old reminder with new deadline |
| Different curb with confirmed no sweeping rule | Cancel old reminder |
| Uncertain curb, missing data, denied permission | Warn; retain existing reminder |
| No observed change before alert | iOS delivers scheduled reminder |
| Already in/near cleaning window | Warn immediately |

**Invariant:** At most one active move-car reminder for the last verified parking curb and applicable next window. An uncertain GPS observation or simple GPS jitter must never cancel an otherwise valid reminder. A native reminder fires unconditionally if still scheduled, so successful changed parking updates cancel or replace it *before* delivery rather than attempting to execute a conditional script at reminder time.

Use Scriptable's Reminder API with a dedicated list and timed due date; test lock-screen delivery. If this is unreliable, use one Scriptable local notification path instead, with a stable identifier and cancellation support. Do not deliver both. Maintain local state and reminder ownership across releases. Serialize or recover overlapping runs.

## 5. Delivery and setup

A single static onboarding page contains:
- **Install Parking Reminder**: real Apple-generated iCloud share link to the Shortcut containing bundled inline JavaScript. No App Store submission.
- **Install Scriptable** link: https://apps.apple.com/us/app/scriptable/id1405459188
- **Setup GIF**: screen recording of initial import, permission prompts, initial snapshot download, and personal CarPlay automation creation.
- Text instructions, explicit test mode, manual park/update fallback and limitations.

The user runs setup once while unlocked to download/copy the snapshot, grant permissions and schedule a labeled two-minute test reminder. The normal parking branch never downloads data and never prompts for interactive input in the background. A test reminder must not modify live parking state.

Personal automations cannot be installed via the share link; the tester creates the trigger once on their own phone.

### GIF storyboard

| Shot | Action |
|---|---|
| 1 | Tap iCloud link, Add Shortcut |
| 2 | Run setup; grant permissions and download the one-time cache |
| 3 | Open Shortcuts → Automation → + → CarPlay |
| 4 | Select Disconnects → Run Immediately |
| 5 | Select SF Parking Reminder and save |
| 6 | Show test reminder and saved automation |

Use an actual supported iPhone screen recording, safe demo data, portrait GIF, readable captions, 25–40 seconds, approximately 480–600 px wide and a 3-second final hold. Include written instructions as a fallback. Verify actual iOS labels on device before recording.

## 6. Acceptance tests

1. Manually run the data builder: all valid pages cached; another invocation uses cache without requests; failed downloads do not replace an existing snapshot.
2. Installation and setup succeed using the iCloud link on a fresh phone.
3. Disconnecting CarPlay on a locked phone creates the correct timed reminder without a network request.
4. No new parking event before the alert → reminder fires, even if the Shortcut isn't running.
5. Confirmed different curb before alert → old reminder is removed/replaced.
6. Same curb, duplicate triggers, ambiguous GPS, missing cache and permission failure → no erroneous cancellation or duplicates.
7. First/third weekdays, holidays, month rollover, overnight windows and DST → expected results in fixture tests.
8. Airplane mode with existing cache → parking lookup and reminder still work.
9. Unrelated reminders remain untouched. Uninstall removes only product-owned items and disables the user-created automation.

Real-device validation is required before release: confirm the posted sign on known blocks (both sides), trigger with the screen locked, and observe actual reminder delivery.

## 7. Explicit non-goals

Periodic data updates; cron or scheduled jobs; remote APIs for parking lookup; user accounts; telemetry; realtime vehicle tracking; a custom native application; perfect knowledge of temporary restrictions. A missed CarPlay event can cause a stale alert. The product is an aid, not a guarantee against tickets.

## References

- DataSF: https://data.sf.gov/d/yhqp-riqs
- SFMTA holiday enforcement: https://www.sfmta.com/getting-around/drive-park/holiday-enforcement-schedule
- Socrata pagination and order: https://dev.socrata.com/docs/queries/limit.html, https://dev.socrata.com/docs/queries/order
- Apple Shortcuts sharing: https://support.apple.com/en-gb/guide/shortcuts/apdf01f8c054/9.0/ios/26
- Apple personal automations: https://support.apple.com/en-euro/guide/shortcuts/apd690170742/ios
- Scriptable: https://scriptable.app/docs/reference/location/, https://scriptable.app/docs/reference/reminder/, https://scriptable.app/docs/reference/filemanager/

**Status:** The data builder is provided as a standalone script, tested with mocked data locally. The live dataset download, parking handler, signed iCloud Shortcut, GIF and iPhone integration are not yet verified or implemented.
