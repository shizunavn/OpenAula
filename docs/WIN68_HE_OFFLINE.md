# WIN 68 HE and WIN 68 HE KZ

Open the keyboard selector while disconnected and choose **WIN 68 HE · Beta testing**. Its pages open inside the normal OpenAula shell. Choose another model in the same selector to switch back. The app also accepts `?offline=win68He&lang=vi` and `?offline=win68HeKz&lang=en`. Save before switching models.

## Beta testing

Manual selection and direct links require confirmation before entering the editor. The normal app also offers the same WIN 68 HE editor when WebHID returns an authorized or newly selected device with VID/PID 2E3C:C365 and usage FF1B:0091. This includes reconnect events for devices the browser can see. These values are shared, so the dialog asks the user to confirm the model. Dismiss it with Escape to stay in the normal app. Discovery inspects descriptors only and never opens this interface.

Both variants share one WIN 68 HE entry. The old KZ URL keeps its separate saved slots, accessible from the editor when previous KZ profiles exist. Firmware equivalence remains unverified.

## What works

Each model has four local slots. Save validates the draft and stores it under OpenAula.witmod.v1.<product>.<slot>. The editor supports per-key Hall settings and switch IDs, normal and Fn mappings, keyboard macro steps, advanced slot data, PRCS pairs, native lighting parameters and two color banks, shortcut masks and polling codes. Numeric settings and effect IDs are for offline preview. Selecting several keys applies edits to the selected group. The preview does not simulate keypress timing, firmware persistence or physical LEDs.

## Isolation

The offline registry is separate from live BoardDescriptor entries. The normal board ID union is also used to restore service profiles and route writes. In particular, win68 still resolves to win68HeMax. The main OpenAula app mounts the appropriate keyboard editor. While the WIN 68 HE editor is selected, the normal device synchronization and auto-connect controller is unmounted. Live Hall uses its own limited WebHID session. The offline driver exposes no transport, has separate disabled read, temporary-write and persistent-write permissions, and rejects sends. Never register it as a live driver without reviewing all three permissions.

WIN68-72fb87649a63 is the P4 evidence batch. The fixture in tests/fixtures/witmod.json contains original outgoing bytes common to both layouts, identity reports including simulated KZ, and emulated SI2828HEARGB v3.14.30 read data. The outgoing cases are C00 through C61, indexed from zero. The six-byte sleep query, preset selection, reset, calibration and gamepad examples are regression vectors only. The KZ catalog entry has no matching firmware. Its editor uses the HE preview range. A VID/PID or name match cannot identify this model by itself.

## Reproduction

Run `node --test tests/witmod.test.mjs` for fixture comparison and negative cases. Full P4 analysis and mock replay remain in the local research workspace under E:\win68_he_re\spec. The browser test should open both offline pages with navigator.hid unavailable, change a Hall value, save, reload, and verify model and slot isolation.

## Pending hardware checklist

1. Record the revision, full interface descriptor, product and firmware version. Keep unrecognized identities locked. Compare an authorized read-only trace to the appropriate snapshot.
2. Exercise all 68 Hall positions. Compare press, hold, release, chords and travel against a USB trace. Hall reports are change-driven and use explicit row and column addresses.
3. Before a reversible test, back up original settings and establish a recovery path. Compare one field, read it back, restore, then verify again.
4. Test persistence across power loss separately. A queued acknowledgement precedes deferred work. Never treat it as a successful flash save. Exclude calibration and reset from routine testing.

## Local Custom RGB and Sync Hall

Select Custom RGB or Sync Hall in the main sidebar. Both share the same 68-key preview. Click keys to latch or release them, adjust simulated travel, or play the demo. The actuation marker uses the configured travel threshold only. Pressure blends the two colors by depth. Ripple starts at each threshold crossing. The Sync Hall switch adds depth modulation to solid, wave and breathing. Save locally stores the effect in the current profile. Playback state and files stay in memory and reset when switching tabs or profile slots.

Sync Hall accepts a local JSON array like [the emulated fixture](../tests/fixtures/witmod-hall-emulated.json). Each queue string holds 65 hex-encoded bytes with prefix 02 01 and a 63-byte Hall payload. Optional at values are nondecreasing milliseconds from zero. Without timestamps the viewer spaces records by 120 ms. An optional kind must match the decoded channel. Limits are 4 MB, 20,000 samples and 600,000 ms. The viewer treats raw 0–340 as a simulated 0–3.40 mm range and defaults to both HE report kinds in file order. A key stays held until release or 300 ms past the last file event. A filtered channel expires each key after 300 ms because the other producer can carry its release. These display assumptions do not establish sensor units or USB frequency. Use the [mixed example](../tests/fixtures/witmod-hall-mixed.json) to check a 900 ms hold with a release from the other path.

## Live Hall Beta

Open Sync Hall and select **Start Live Hall Beta** in a WebHID browser. The picker filters for the Witmod interface. The shared WIN 68 HE entry accepts SI2828HEARGB 3.14.30 or SI2828KZHEARGB with a valid firmware version string. The previous KZ workspace accepts SI2828KZHEARGB and keeps its own profile slots. The manufacturer's web configurator sends identical Hall start and stop packets for both models. KZ firmware and physical behavior still need verification. It stops a previous session, waits for acknowledgement, then starts reporting. The viewer displays both report kinds and tracks release across them. Travel in millimeters is an estimate within the preview range. Values above that range are displayed as raw readings.

Use **Stop Live Hall** when finished. Switching tabs, switching profiles, hiding the page and leaving the workspace also request a stop. After a USB interruption, reconnect and start the beta again to clear a stale Hall mask. A physical keyboard is still needed to validate timing, travel units and disconnect behavior.

Live Custom RGB remains in development. Firmware emulation covers normal RGB exit and reproduces retained mode flags after USB reset. Hardware validation must cover actual frame delivery, interrupted frames and restoration of the original lighting. The installer does not participate in either feature.

## P5.5 and P6 handoff (untested)

The offline route shares AppRail, SidebarItem and shell styling with the connected workspace. It still owns the sparse keyboard view, draft and local slots. Existing v1 profiles can omit the optional base-layer binding. Assigning a macro or advanced slot replaces the other assignment. Removing a slot clears references. Advanced bindings use the OEM base record from wmIndex 1342–1346. The editor also exposes millimeter controls, step ordering, native mode IDs and kHz labels. All HE settings shown on KZ remain estimates.

See [RGB and Hall evidence](WIN68_HE_STREAMS.md). The research directory E:/win68_he_re/p6 contains extract.py, the two maps, capability JSON and fixtures. It is outside the repository. The tracked Hall fixture has synthetic sensor inputs. The profiles and hardware configuration remain local to the workspace.

Run `node --test tests/witmod-live-hall.test.mjs` to exercise the beta lifecycle using the WebHID mock and firmware-derived reports.
