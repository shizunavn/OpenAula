# WIN 68 HE and WIN 68 HE KZ

Open the keyboard selector while disconnected and choose the **Offline only** entry. The app also accepts `?offline=win68He&lang=vi` and `?offline=win68HeKz&lang=en`. Returning to OpenAula opens the normal device workspace. Save before leaving.

## Experimental warning

Manual selection and direct links require confirmation before entering the editor. The normal app also offers the same WIN 68 HE editor when WebHID returns an authorized or newly selected device with VID/PID 2E3C:C365 and usage FF1B:0091. This includes reconnect events for devices the browser can see. These values are shared, so the dialog asks the user to confirm the model. Dismiss it with Escape to stay in the normal app. Discovery inspects descriptors only and never opens this interface.

Both variants share one WIN 68 HE entry. The old KZ URL keeps its separate saved slots, accessible from the editor when previous KZ profiles exist. Firmware equivalence remains unverified.

## What works

Each model has four local slots. Save validates the draft and stores it under OpenAula.witmod.v1.<product>.<slot>. The editor supports per-key Hall settings and switch IDs, normal and Fn mappings, keyboard macro steps, advanced slot data, PRCS pairs, native lighting parameters and two color banks, shortcut masks and polling codes. Numeric settings and effect IDs are for offline preview. Selecting several keys applies edits to the selected group. The preview does not simulate keypress timing, firmware persistence or physical LEDs.

## Isolation

The offline registry is separate from live BoardDescriptor entries. The normal board ID union is also used to restore service profiles and route writes. In particular, win68 still resolves to win68HeMax. The offline entry point loads the workspace instead of mounting App, so device synchronization, service restoration and auto-connect are absent. The offline driver exposes no transport, has separate disabled read, temporary-write and persistent-write permissions, and rejects sends. Never register it as a live driver without reviewing all three permissions.

WIN68-72fb87649a63 is the P4 evidence batch. The fixture in tests/fixtures/witmod.json contains original outgoing bytes common to both layouts, identity reports including simulated KZ, and emulated SI2828HEARGB v3.14.30 read data. The outgoing cases are C00 through C61, indexed from zero. The six-byte sleep query, preset selection, reset, calibration and gamepad examples are regression vectors only. The KZ catalog entry has no matching firmware. Its editor uses the HE preview range. A VID/PID or name match cannot identify this model by itself.

## Reproduction

Run `node --test tests/witmod.test.mjs` for fixture comparison and negative cases. Full P4 analysis and mock replay remain in the local research workspace under E:\win68_he_re\spec. The browser test should open both offline pages with navigator.hid unavailable, change a Hall value, save, reload, and verify model and slot isolation.

## Pending hardware checklist

1. Record the revision, full interface descriptor, product and firmware version. Keep unrecognized identities locked. Compare an authorized read-only trace to the appropriate snapshot.
2. Check that all 68 Hall addresses arrive in order. Reject missing, late, duplicated and swapped reports. Keep drafts unchanged on failure.
3. Before a reversible test, back up original settings and establish a recovery path. Compare one field, read it back, restore, then verify again.
4. Test persistence across power loss separately. A queued acknowledgement precedes deferred work. Never treat it as a successful flash save. Exclude calibration and reset from routine testing.

Live USB, sensor streams, firmware updates, application-triggered profiles, custom RGB streaming and Sync Hall remain disabled here. No claim of physical validation is made.
