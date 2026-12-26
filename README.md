# Street Sweep Guard

[Share the iPhone setup page](https://joshzastrow.github.io/street-sweep-guard/)

[Add Street Sweep Guard](https://www.icloud.com/shortcuts/c9465f88574e4bcdba7c9c7354b746a2) · [Setup guide](docs/setup.gif)

Install Scriptable first. Run the Shortcut once. Choose Always Allow for Scriptable. Check Reminders for TEST after two minutes. On iOS 27 enable the included CarPlay disconnect trigger. On iOS 26.3 create a personal CarPlay disconnect automation that runs this Shortcut immediately. Disable any older automation first.

See UAT.md for test coverage and limits.

On macOS 27 use npm ci --prefix installer, then node installer/build.cjs /tmp/guard-build. Run node installer/verify.cjs /tmp/guard-build/unsigned.shortcut. To compare a downloaded iCloud workflow with the exact unsigned original, pass the public plist first and the original second. Do not sign or share draft builds. Run swift docs/guide.swift to render the GIF.

## Local development

Run these commands from the extracted project with Node 20 or newer.

```sh
node harness.cjs
node --test parking.test.js
node build.mjs
```

The mock replays a Monday in December 2026 on Hayes between Gough and Octavia. Expect armed, unchanged, review, armed. The north curb is due Tuesday at 7 am Pacific for 8 am cleaning. The south curb moves it to Wednesday. All effects stay in memory.

Open _site/index.html after building. The public installation link points to the signed release. Publishing the page does not change the Shortcut.

## Publish

Use this directory as the Git repository root. Commit the snapshot together with .github/workflows/pages.yml. Enable GitHub Pages with GitHub Actions as source. Pull requests run tests. Main pushes and manual runs on main publish the page with the snapshot URL embedded. No credentials beyond the workflow token are needed. Only _site is published.

Run node pull-data.mjs manually to check the cache. Use node pull-data.mjs --force only for a deliberate replacement. Existing installs keep their snapshot. To replace it manually remove only sf-sweeping.geojson in Scriptable local storage and repeat setup. Keep parking-state.json and reminder notes intact.

## Beta checks

Validate both sides against signs, precise location access, lock-screen disconnect and delivery, and airplane mode on a real iPhone before distribution. The GIF uses six illustrated panels for three steps. Apple approved the shared installer. Clean iPhone installation and device recording remain unverified. The file lock is best effort and expires after two minutes. Subsequent verified runs repair duplicate managed reminders. No verified no-sweep flag exists in the downloaded feed, so missing rules always retain the prior reminder. Holiday-only coverage requires review. Regular weekday restrictions remain scheduled on holidays.
