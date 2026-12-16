# WIN 68 HE and WIN 68 HE KZ

Both models live in the standard OpenAula workspace. Pick **AULA WIN 68 HE** or **AULA WIN
68 HE KZ** (`· Beta testing`) in the keyboard selector and every page — Actuation, Rapid
Trigger, Remap, Macros, Advanced Keys, PRCS, Lighting, Device settings — uses that board's
68-key layout. There is no separate editor and no `?offline=` link.

They are the first boards that are edited without a HID session. Selecting the model,
switching profile slots, saving or reconnecting never opens the vendor interface, so the
panel reports **Local profile** and the save button reads **Save locally**.

## Where the profile lives

Each model has four slots stored in this browser under
`OpenAula.witmod.v1.<product>.<slot>`, where `<product>` is the USB product string
(`SI2828HEARGB`, `SI2828KZHEARGB`). Records keep the UI data model, not firmware packets, so
a reload reads back exactly what Save persisted.

Remap layers, macros, advanced bindings, PRCS pairs, lighting and polling are part of that
browser profile. The keyboard keeps its own factory values for all of them, and the app does
not pretend otherwise. An older beta record (numeric matrix indices, Hall values in 0.01 mm
units) is migrated onto key ids the first time it is read; out-of-range values are clamped to
the board limits instead of failing the load.

## RGB preview

RGB Settings offers Off and Custom. Custom paints individual keys in the 68-key layout and previews the profile brightness. **Save locally** stores the draft. **Reload browser profile** reads the saved slot again. Rhythm Sync and Gamepad are unavailable for these models.

## Live Actuation and Rapid Trigger write

`Write Actuation/RT to keyboard` in the device panel writes the values of the selected keys
to the keyboard. The write action is limited to `SI2828HEARGB` firmware **3.14.30**, the only build with capture evidence for
the trigger command (`0x21`, sub-command 24).

The write runs as one batch:

1. Live Hall is stopped first, so no stream interleaves with the write.
2. The shared WebHID session is opened, or reused when Live Hall already opened it.
3. The current trigger table of every selected key is read as a backup.
4. Keys whose values already match are skipped; the rest are grouped and written.
5. The firmware sends no trustworthy acknowledgement, so after a 30 ms settle each written
   key is read back at its own row/column address.
6. A mismatch stops the batch, restores the backup table, and reports that restore verified.

Only a matching readback is reported as written. A write survives a power cycle only once the
keyboard is replugged and read again.

Rapid Trigger maps to mode `12` (single sensitivity) or `13` (split press/release), and
disabled Rapid Trigger maps to mode `0`; distances are converted to 0.01 mm units clamped to
0.08–3.40 mm.

Refused on purpose:

- **WIN 68 HE KZ** — no firmware evidence for the write path, so nothing is sent.
- Any firmware other than 3.14.30, and a connected model that differs from the selected one.
- Reset, calibration, factory reset, macros, advanced keys, PRCS, custom lighting, music,
  polling, gamepad and sleep commands. They are not reachable from the UI and the transport
  rejects any operation outside `0x0D` and `0x21`.

## Live Hall

Start Live Hall from the Hall test control in the standard pages. The picker filters for the
vendor collection `2E3C:C365` / `FF1B:0091`; the selected board must match the reported
product, and HE additionally requires the verified firmware string. The session sends the
Hall stop command, waits for its acknowledgement, then starts a mask built from the board's
own Hall positions.

Stopping keeps the HID interface open so a following write reuses it. A USB disconnect ends
the stream and asks for a replug, because the Hall mask survives inside the keyboard until a
new stop command clears it. Travel in millimeters is an estimate inside the preview range;
values above it are shown as raw readings.

## Evidence and limits

- Fixtures: `tests/fixtures/witmod.json` (identity, C00–C61 outbound frames, emulated reads),
  `tests/fixtures/witmod-hall-emulated.json` and `tests/fixtures/witmod-hall-mixed.json`.
- `src/protocol/witmod/capabilities.ts` reports `hardwareVerified: false` and a `null` Hall
  frequency because neither has been measured on a device.
- The KZ catalog entry has no matching firmware. Its editor uses the HE preview range.
- VID/PID and product name are shared, so a match alone cannot identify the model.

## Tests

```powershell
node --test tests/witmod.test.mjs             # fixture comparison and negative cases
node --test tests/witmod-board.test.mjs       # local board descriptors and detection
node --test tests/witmod-local-profile.test.mjs
node --test tests/witmod-live-hall.test.mjs   # Hall lifecycle against a WebHID mock
node --test tests/witmod-live-write.test.mjs  # backup, diff, readback and rollback
node --test tests/witmod-playback.test.mjs
```

Full protocol evidence is in [WIN68_HE_STREAMS.md](WIN68_HE_STREAMS.md).

## Pending hardware checklist

1. Record the revision, full interface descriptor, product and firmware version. Keep
   unrecognized identities locked.
2. Write Actuation on one key: mode `0`, then mode `12`, then mode `13`, comparing each
   readback and the physical key before restoring the original value.
3. Replug or power-cycle and read the key again before calling the write persistent, then
   restore the factory value the same way.
4. Exercise all 68 Hall positions with Live Hall and compare press, hold, release, chords and
   travel against a USB trace. Hall reports are change-driven and use explicit row and column
   addresses.
5. Repeat the Hall start/stop sequence on a KZ unit before enabling anything beyond its
   current read-only profile.
