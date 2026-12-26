# Street Sweep Guard · iPhone acceptance test

**Beta.** The previous release failed on 26.3. The table below describes that legacy build.

| Check | Observed |
| --- | --- |
| Open public release 66103a41e0824fa699a27432e26343b7 | Safari displayed Street Sweep Guard and Get Shortcut. Shortcuts displayed Add Shortcut. |
| Preserve existing copies | Keep Both created Street Sweep Guard 2. The app returned to Gallery. The tile was at the top of Library → All Shortcuts. |
| First run | Allowed the Shortcut to run Scriptable actions. Shortcuts reported a missing parameter. Show identified the first inline action as obsolete and directed the user to Run Script with inline JavaScript and typed input. |
| CarPlay | No Street Sweep Guard trigger appeared under Automation on this phone. A trigger in the shared file does not confirm activation on a device. |
| Reminder delivery | Blocked before setup. No TEST reminder scheduled by this run. |
| Locked disconnect | Requires an actual vehicle or CarPlay test rig. |

## Private replacement

The sample returned 123 on iOS 26.3. Both actions now use Scriptable’s UnifiedRunScriptIntent with inline JavaScript and no external input. The signed private copy synced from the Mac. On iOS 27, running it from Shortcuts reached the Scriptable permission prompt. This does not verify installation or trigger activation.

All nine local tests passed. The generated Shortcut passed simulated setup, parking and duplicate checks for 26.3 and 27.0.

## Retest before distribution

1. Confirm the first action passes INSTALL_GUARD to the setup branch on the phone. Verify that setup opens Scriptable and parking runs in the background.
2. Verify first run on a clean phone and an existing installation. Confirm a single TEST reminder arrives after two minutes. Confirm another run uses the parking path.
3. On iOS 26, test a manually created personal automation that runs the same Shortcut. On iOS 27, check whether the imported trigger appears and can be enabled.
4. Verify a real locked disconnect, correct curb and alert time. Repeat with no network. Confirm no duplicate reminder.

## Draft version check

The native actions read System Version and match the major version before the Scriptable actions. The other branch shows update instructions and ends. After an update, run the replacement Shortcut manually. The page must also state the requirement because iOS can reject an import before any action runs.

## Revised beta · December 25

The equality condition failed on iOS 27. The corrected Shortcut tests for any output. Parking returns none. The signed build installed the bundled script and scheduled TEST at 3:53 PM. Spotlight confirmed the Reminders item. Mock disconnect returned Hayes St north, alert at 7 AM before 8 AM cleaning. The edited Shortcut showed the disconnect trigger with Enabled off. The new iCloud download passed comparison and both simulated versions. Notification presentation, physical CarPlay and full setup on a 26.3 phone remain unverified.
