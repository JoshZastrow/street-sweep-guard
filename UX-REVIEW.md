# Street Sweep Guard — beta readiness checklist

**Decision: hold the public install link.** The prototype can simulate a parking event. A new user cannot yet install from a verified link or tell whether their first CarPlay disconnect worked.

Current revision adds offline preview, status, cancellation, pause and resume. The findings below describe the initial audit. Device sign-off is still pending.

## What the user is buying into

“After you park in San Francisco, get a reminder an hour before street cleaning when we can identify your curb.” Keep posted signs authoritative. A missed disconnect or uncertain fix can leave the previous reminder in place. Never imply ongoing monitoring.

Use **Street Sweep Guard** as the name on the landing page, Shortcut preview and tile, script, automation action, Reminders list and alerts. It already matches the list and menu. Use **Add Street Sweep Guard** for the installation link. Apple generates the URL. Control the visible label and shared Shortcut title, then verify both on a second phone.

## What I verified

| Surface | Finding |
| --- | --- |
| Distribution | Neither project copy contains an iCloud Shortcut URL or .shortcut file. README lists sharing as outstanding. A link outside the project remains unverified. |
| docs/setup.gif | Seven scenes under three headings. The highlight selects parking 2.js. The last frame returns to Downloads. Nothing demonstrates a saved automation or successful reminder. |
| docs/index.html | Three numbered items followed by manual Shortcut construction and a second automation sequence. The user must understand file types, naming and the park parameter. |
| build.mjs and _site/parking.js | The local build contains DEPLOY_URL and opens a file picker. A build with an HTTPS base injects the snapshot URL. No live download was verified. |
| parking.js | Setup schedules a test. Mock uses simulated coordinates and skips reminder writes. A normal background success returns text without showing it. The app displays moveBy but omits remindAt. |
| parking.test.js | Six tests passed at initial review locally. They do not exercise Apple import, permissions, real GPS, locked execution or notification delivery. |

## P0 — required before inviting testers

- [ ] **Prove the install path first.** On iPhone, prototype the spec’s shared Shortcut with Scriptable’s inline action. Test whether it can run the bundled code, access the same offline cache across runs, and finish while locked. Test memory use with the full snapshot. If this fails, document the separate script import and measure it as an extra step. Do not advertise a three-step install until the path is proven.
- [ ] **Publish one canonical entry point.** Use the proposed title before generating an Apple iCloud link. Save the URL in release configuration. Check that a second Apple account sees the right preview, imports it and runs without a missing script reference. Test repeat installation. Keep ZIPs, raw JS, file renaming and copy/paste out of the primary flow.
- [ ] **Make first run unambiguous.** First unlocked run should explain location and Reminders access, install and validate the hosted snapshot once, and schedule a clearly labeled test. Offer Retry for download failure and specific permission recovery. Background parking must never prompt, download or start setup.
- [ ] **Separate test success from vehicle success.** Show the exact scheduled test time and where to find it. Ask whether the alert arrived. If missing, check the Reminders list and notification settings before retrying. Do not infer delivery from a successful save.
- [ ] **Walk through the device-specific trigger.** Show actual iPhone screens for Shortcuts → Automation → CarPlay → Disconnects → Run Immediately → Street Sweep Guard → Save. Verify labels on the supported iOS version. Explain how to reopen the saved automation. Never label it enabled based solely on Shortcut installation.
- [ ] **Make the first live event observable.** After saving, read back the owned reminder and check its timed due date. Offer one first-success confirmation with street, curb, alert time and cleaning start. Keep subsequent unchanged runs quiet. Provide a read-only status view with last attempt, last confirmed curb, upcoming reminder and a manual retry. Distinguish manual runs from automation only if the trigger is reliably identified.
- [ ] **Protect trust on failure.** For an uncertain curb, state whether an earlier reminder still exists and which street it covers. For a failed write, recheck before claiming anything was saved. Keep simulation visibly labeled, including urgent alerts. A mock must never mark setup or CarPlay verified.

## Proposed three milestones

| User goal | What happens | Visible proof |
| --- | --- | --- |
| 1. Add Street Sweep Guard | Install Scriptable if needed, then open the shared link and add the Shortcut. | The named tile appears in Shortcuts. |
| 2. Test reminders | Run once unlocked, grant access and wait for the two-minute test. | “Test scheduled for 7:56 PM. Next, connect CarPlay.” User confirms receipt. |
| 3. Connect CarPlay | Save the personal automation, then disconnect while parked. | “Hayes St · North side. Reminder set for Tue 7 AM. Cleaning starts at 8 AM.” |

These are milestones with multiple taps. Until a live run succeeds, say **Waiting for first parking update**. For ambiguity, use **Couldn’t confirm this curb. Your Hayes St reminder is still set. Check signs or try again.** Only name a previous reminder after verifying it exists. A scheduled reminder cannot prove an alert was seen.

## P1 — polish and release safeguards

- [ ] Replace the GIF after the flow is stable. Use a clean phone, real import preview, exact permission prompts, saved automation and first success. Provide stills and accessible text for each milestone. No unrelated files, code screens or duplicate filenames.
- [ ] Move Mock disconnect to diagnostics. Use Test reminders for the real two-minute check. Separate removal from routine actions and confirm it. Explain that removing the automation is a separate step.
- [ ] Add release checks for a missing share URL, placeholder snapshot URL, broken assets and invalid snapshot. Verify the deployed page on mobile Safari. Keep a tested rollback link and record the iOS and Scriptable versions.
- [ ] Test updates, duplicate imports, deleted reminders, stale data, notification denial and removal. Preserve unrelated reminders. Explain what stays local and what Apple may sync.

## Sign-off evidence

- [ ] Three first-time testers complete setup without coaching. Record elapsed time, taps and hesitation. Each can point to the saved trigger, explain what the test proved and find the next reminder.
- [ ] On a clean iPhone, capture the shared preview, two-minute lock-screen alert, saved automation and real locked disconnect. Compare both sides of a posted block. Confirm exactly one timed reminder, then observe delivery with the script closed.
- [ ] Repeat offline after setup. Move across the street, repeat a disconnect and simulate poor accuracy. Verify replacement, no duplicates and a clear warning. Record failures alongside the successful run.

Apple documents [sharing a Shortcut through iCloud](https://support.apple.com/guide/shortcuts/share-shortcuts-apdf01f8c054/ios) and [device-specific automations](https://support.apple.com/guide/shortcuts/intro-to-personal-automation-apd690170742/ios). Both need separate acceptance checks.
