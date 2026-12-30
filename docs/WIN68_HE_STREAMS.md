# RGB evidence for SI2828HEARGB 3.14.30

Batch WIN68-72fb87649a63. The KZ firmware and physical LED order are unknown. All payload offsets exclude the WebHID report ID.

## Onboard effects

The main `0x0A` reply returns `02 01 03 09 04 00 0e 0f 06 07 0b 0c 10 08` followed by `a5 5a 04 04`. The last two bytes are maximum speed and brightness. The [AULA effect names](https://hed.aulacn.com/config/language.json) and the control flags in `wmIndex.js` map these IDs to the OpenAula catalog. The local profile reserves `0` for Off and `1` for Custom. Firmware uses `0` for Static and `1` for Breath, and represents Off with `power=0`. The browser renders simulations on the 68-key layout for both models.

In the HE 3.14.30 emulator, 46 synthetic `0x07` configuration writes passed through the USB OUT callback and command dispatcher. A separate `0x07` read returned the requested colors, levels, direction and power in every case. Radar and Striation returned direction codes `6/7` for writes using `0/1`. The write sets the configuration and per-mode save flags. The deferred persistence task reached the mocked record writer with record `3` for the active configuration and `5 + mode` for the effect parameters. Restoring the initial active effect succeeded in the emulator. The harness mocks the USB PHY, RTOS queue and Flash writes. Physical LED output and persistence across power cycles require a hardware test.

Before enabling **Apply to keyboard**, record the exact product and firmware, the advertised catalog, the tested modes and parameters, a visual check and readback after one explicit write, the observed state after unplugging and reconnecting, and readback after restoring the original effect. Applying an effect can change its saved parameter record, so preserve the test mode's earlier settings as well when testing on a configured board. HE and KZ require their own results.

Once a model and effect have passed this test, the browser accepts another firmware version on the same model if its mode list and speed/brightness limits match the tested catalog and its current lighting state can be decoded. This check uses read commands before the first write. Matching replies are a compatibility check and cannot prove identical write behavior on newer firmware. Every write still requires readback. The browser gate currently authorizes no model for onboard RGB writes.

## Static custom colors

agreement.deobf.js 1479–1506 builds RGB triples at 3 × sparse index. Opcode 09, selector 0 or 1, eight ordered pages of 54 × 7 + 18 bytes. Firmware 08011088 calls 080126CE. The latter uses 18 pixels per page, a 132-entry pointer table at 0801DB34, and a terminal condition of page >= 7. The 68 low RAM records correspond to the physical layout indices. See LED_MAP.json for logical offsets only.

The two bank selectors can trigger deferred flash programming. Never loop these pages for animation. The alternate selector 2 skips the normal flag setters in this handler and 0801544E skips both bank copies. Its semantics are unverified, so no encoder or live path is provided.

## Music candidate

C02/C03 toggle opcode 17 hex. The handler at 08011566 modifies bits 2 and 11 at 2000D230 and clears a counter at 2000D236. On exit it requests events 1 and 8 through 08015690. A separate firmware-only handler at 080113B0 (opcode 0F) checks those bits, invokes the shared RGB unpacker and signals display state at 2000C1D4 or 2000D1E4. With both music bits set, the nonzero selector is rejected. No matching frame sender was identified in the captured JS. Direct flag changes here do not establish RAM-only behavior across background tasks, exit, timeout or reconnect. No inferred HID command is emitted.

C18 returns fourteen main modes followed by A5 5A 04 04. The UI adds mode 10 per agreement lines 67–72. C19 returns only the trailer, so side LEDs remain preview only. The existing host renderer needs a layout adapter using logical key IDs and a verified transient transport before live deployment.

## Next evidence

Trace background consumers and recovery across multiple frames. Obtain a vendor trace on matching hardware, confirm active order, end-to-end readback, power-cycle behavior and stop/restore. No frame rate has been measured.

# RGB memory flow

All addresses hexadecimal, HE 3.14.30 only.

- 080126CE scatters triples via 0801DB34 into per-position RAM records. W is index 46, record 2000066C, logical byte 138.
- 0801544E gathers records into 2000C283 and 2000C40F, 66 bytes per matrix row. Isolated helper replay with P4 C27/C28 yields 0A 14 1E at offset 138 in both cases. This bypasses the scheduler. P4 full handler readback returned zeros there and remains unresolved.
- 080061E0 marks bit 3 of 200019BC. 080065A8 marks bits 5/6 by bank and jumps to 08006E5C. This may run before the gather completes.
- 080068B2 checks mask 60, dispatches 396-byte writes via 080058CE to 08022650 and 080227DC and clears the bits. 0800591A calls 08009BC0, which enables programming through 40023C10 and stores a word. The reverse load path is 08006D82–08006D96. This is static evidence of a persistence path, not a measured write per frame.
- No peripheral writes were emulated. RGB_FIXTURES.json contains helper results and a comparison offset using a hypothetical 64-byte stride for contrast.

# Hall input evidence for SI2828HEARGB 3.14.30

Batch WIN68-72fb87649a63. KZ has layout evidence only. WebHID report ID 1 is external to the 63 payload bytes. Offsets below start at zero.

- agreement.deobf.js 950–978 selects a column mask of 22 bytes, row bit per key. C05/C06 are recorded start and stop calls. 08011998 copies the mask to 2000E86C, 080119E0 clears it. Both return opcode 21 hex with payload[4]=1, payload[5]=0. Neither contains travel.
- 08018648–08018742 and 08018FF4–0801904A gate individual samples on the same mask. The queue prefixes 02 01 precede the payload. Require opcode 21 hex and the pair (payload[4],payload[5]) equal to (3,1) or (5,1). Byte 4 cannot be treated as a generic payload length. Bytes 6,7 are row and column. Bytes 8,9 form a little-endian unsigned value. Reject gaps in the 6 × 22 matrix. Never infer index from arrival order.
- agreement.deobf.js 525–531 checks byte 5 only, so both forms can drive the same display. The display discards the coordinates. For HE 3.14.30 see the shared travel evidence below. Keep the kind for diagnostics. Apply millimeters only when the version-specific unit and range are known. C07–08 are configuration reads.
- The tracked tests/fixtures/witmod-hall-emulated.json contains emulated excerpts using W, raw 123 and a synthetic sensor context. The tail is opaque. These are not physical captures. No data proves continuous coverage, frequency, release semantics or synchronization.

Before live use establish session ownership, start and stop behavior, stale sample handling, per-key rate and completeness under simultaneous presses. Use one shared reader for browser, gamepad and RGB if validated. Clear values on disconnect or ownership change. Keep the service disabled pending hardware evidence.

## Follow-up on HE 3.14.30

The following analysis applies to the image with SHA-256 `56df11f56f323c89ce59884150310ba0201768a48d38f7c9bfe96ebf76868561`. The peripheral configuration matches the AT32F402/405 family. Exact silicon and oscillator frequency remain unmeasured. The [Artery reference manual, clock distribution](https://www.arterychip.com/download/RM/RM_AT32F402_405_EN_V2.01.pdf#page=55) specifies the timer multiplier at APB divisor 1. The [Artery driver library](https://github.com/ArteryTek/AT32F402_405_Firmware_Library) provides the ADC and DMA field definitions.

### Acquisition timing

- At 080196D0–080196D4 the Hall task calls 0800AE16 with TMR1 and 1. The helper sets bit 0 of CTRL1, enabling the counter. The previous output-enable call at 080050CE controls a different bit.
- Assuming HEXT 8 MHz, PLL 72 / 1 / 4 and APB2 /1 give TMR1 144 MHz. DIV 26 and PR 249 imply 144 MHz / 27 / 250 = 21,333.33 triggers/s. Each trigger is 46.875 μs apart.
- 0800525A–08005342 sets ADC divider encoding 0 (AHB /2), scan on, repeat off, ordinary length 15 (encoded 14), TMR1 CH1 trigger and DMA. The 15 calls to 08008B34 program channels 0–14 in rank order 1–15 with sample code 3 (28.5 cycles).
- 080050E4–08005134 sets DMA1 channel 1, DMAMUX request 5 (ADC1), fixed ADC data register 4001204C, incrementing memory, halfwords on both sides, looping, high priority, full-transfer interrupt. 080097CC writes the count directly. DTCNT 15 means **15 transfers**, 30 bytes plus a two-byte gap in a 32-byte slot. The comparison loop ends at 15 (08005B6C).
- 08005A72–08005A88 rotates eight slots and programs the next destination. GPIOB selection follows 0801CAD2. With one complete sequence per trigger and successful rearming, a given key is sampled every 375 μs, about **2,666.67 samples/s**. Neither the filter output nor USB report frequency follows directly from this estimate.

### Mapping from scan inputs to key codes

The 8 × 16 table at 0801D934 has 72 non-null entries. The exclusion bits at 0801FE60 remove four entries. The remaining 68 pointers match the 0801DB34 table one-to-one. Initialization at 08004A42 stores the logical row and column in record byte 17. Both processing paths check the exclusion mask at 080181D6 and 08018D98. Columns below are ADC channels. PB denotes the GPIOB selector inferred from the firmware. A dash denotes no mapped key.

| Slot | PB | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 9 | – | – | – | – | – | – | – | – | – | – | – | – | – | – | – |
| 1 | 8 | Escape | Digit1 | Digit2 | Digit3 | Digit4 | Digit5 | Digit6 | Digit7 | Digit8 | Digit9 | Digit0 | Minus | Equal | Backspace | Insert |
| 2 | 7 | Tab | KeyQ | KeyW | KeyE | KeyR | KeyT | KeyY | KeyU | KeyI | KeyO | KeyP | BracketLeft | BracketRight | Backslash | Delete |
| 3 | 6 | CapsLock | KeyA | KeyS | KeyD | KeyF | KeyG | KeyH | KeyJ | KeyK | KeyL | Semicolon | Quote | – | Enter | PageUp |
| 4 | 5 | ShiftLeft | – | KeyZ | KeyX | KeyC | KeyV | KeyB | KeyN | KeyM | Comma | Period | Slash | – | ShiftRight | PageDown |
| 5 | 4 | ControlLeft | MetaLeft | AltLeft | – | – | Space | – | – | AltRight | KeyFn | ControlRight | ArrowLeft | ArrowDown | ArrowRight | ArrowUp |
| 6 | 3 | – | – | – | – | – | – | – | – | – | – | – | – | – | – | – |
| 7 | 2 | – | – | – | – | – | – | – | – | – | – | – | – | – | – | – |

### Queue behavior

The DMA interrupt compares each sample with the reference. A difference of at least 80 sets state byte +1 at 20000048. When +6 is set, +7 is zero and the list has room, the ISR appends ADC channel and slot to two arrays at 20000EC8 and 20000ED8. Byte +0 is the count, capped at 16. The type-2 consumer clears it at 0801927A. The type-1 consumer checks it before and during its full scan. A pending list can interrupt the full scan.

At 08005B7C the ISR can request type 2. On wrap it can then request type 1 at 08005C44. Byte +6 arms collection. Byte +7 (2000004F) is also used by flash routines. Value 4 blocks the wrap path, other nonzero values count down. Bytes +1/+2 request processing after a change or periodic refresh. Byte +3 sets +2 after twelve idle wrap checks. Byte +4 reaching 25 sets +5 to 26, delaying idle work while changes can still pass.

An isolated run from 08005A8C to 08005C74 with a stubbed queue produced [2] for a slot-2 change and [2,1] for a synthetic slot-7 change. Slot 7 has no mapped keys. An unarmed wrap, a blocked wrap and a delta of 79 each produced no request in the chosen initial state. The task at 080196F4 drains messages serially. These results establish that requests can coexist, without proving concurrent USB delivery, successful enqueue under load or two reports for one key. Both report builders reproduced the tracked W fixture.

### Music renderer and persistence boundary

080159A4 calls 0801477C. In music mode this checks and clears mask 08 at 2000C1D4 before 08014698 traverses the main records. The side path at 08016588 checks bit 11 separately. With both music bits set, the main path is the candidate for transient frames.

Two isolated cycles used the recorded C02/C03 toggles and synthetic internal handler buffers derived from C27. Three full frames per cycle changed W input from RGB (10,20,30) to (12,20,30). With synthetic brightness 2 the output at record +6 ended at (6,10,15). The main flag was set and consumed six times. No writes touched the monitored dirty words or either bank buffer. Exit requested events 1 and 8 each time. The handler did not restore the old W record immediately. The initial zero-brightness failure is investigated below.

This first pass stubbed the response queue and event dispatch. The following experiment extends coverage through the task handlers and normal persistence callback.

Reproduce from the research workspace with `rtk python p6/continue_offline.py`. The script checks the image hash, sparse map, tracked queue fixture, ISR cases and main RGB trace. It records results in `p6/CONTINUATION.json` and leaves P4 and the old staging fixtures untouched.

## Music exit and interruption experiment

Run `rtk python p6/music_followup.py` in the research workspace. The script outputs `p6/MUSIC_FOLLOWUP.json`. All addresses below refer to the same HE image. The synthetic 0F inputs stay inside Unicorn. USB endpoints, queue replies, RTOS event delivery and timer calls are simulated.

**75 cases** cover 14 native effect IDs plus custom mode 10 at brightness codes 0–4. Each run uses the same synthetic palette and side mode 0. W receives the test color. Each case compares the first nine bytes of all 68 logical records after exit and one render against an independent initialization with the same mode, palette and brightness. All 5,100 comparisons matched. This covers one render, not elapsed animation phase or physical light output.

- **Instrumentation.** With Unicorn 2.1.4 a global write hook reproduced an unmapped read at 080146C4 for mode 0, brightness 0. Restricting the hook to the dirty words and both bank buffers eliminated that failure. Removing the write hook produced identical results in all 75 cases. Zero brightness yielded black for W during music. This isolates the failure to instrumentation in this setup. No firmware instructions were patched.
- **Exit.** The actual event helper 08015690 requested masks 1 and 8. Simulated delivery of both to 08015824 dispatched 08014712 and 080164F0 and requested two timer updates. The main renderer 0801477C then rebuilt output. Sending synthetic music data before entry or after exit left the W record unchanged.
- **Persistence.** The normal deferred callback at 08006AA6 was invoked once during music and once after exit in each case. No monitored programming, erase or persistence helper ran. No write hit 200019BC–200019CB or either 396-byte bank. A separate positive control with dirty bit 0x20 reached the erase helper 08005930 and stopped before execution. Forced saves with argument 1 and unrelated dirty state remain outside this experiment.
- **Lost exit.** Class teardown 08010514 followed by initialization 080104C0 retained music flags 0x804 with simulated endpoints. Sixteen idle task iterations left them set. The 1,500-count branch at 0801AB30 clears bit 1 using 2000D234. It left the music bits and a sentinel in 2000D236 intact. Initialization at 080049A0 clears the music bits separately. The OEM page unload and disconnect handlers (wmIndex 2348 and 3017) contain no explicit music exit. No dependable automatic recovery was found.

**Decision.** The observed main renderer behaves as a transient RAM path in the tested cases. Keep live streaming disabled. A matching board is needed to establish vendor packet provenance, timing, visible output, interrupted transfer behavior, persistent state and safe recovery when the host disappears. The experiment does not cover KZ, true bus reset, power loss or concurrent saves.

## HE 3.14.30 USB interrupts and Hall conversion

The local image is fw/candidate-256KiB.bin, SHA-256 `56df11f56f323c89ce59884150310ba0201768a48d38f7c9bfe96ebf76868561`. Run `rtk python p6/recovery.py` and `rtk python p6/music_isr.py` from E:/win68_he_re. Results are in p6/RECOVERY.json and p6/MUSIC_ISR.json. This experiment uses synthetic SRAM, peripheral registers, conversion inputs, timestamps and RTOS delivery. No device was opened.

### USB recovery

The interrupt entry 08004E92 passes 20000A14 to 0800FCFC. Injected status and mask bits 11, 31, 29, 12 and 13 individually in that order, following the [AT32 USB register definitions](https://github.com/ArteryTek/AT32F402_405_Firmware_Library/blob/master/libraries/drivers/inc/at32f402_405_usb.h#L585-L604). The experiment used two values of the enumeration speed field, the class table at 20000130 and simulated low-level endpoint and clock operations. Bit 29 alone had no observed class callback. This cannot model a physical cable pull or loss of power.

Suspend and wake dispatched events 2 and 3 to 0801086C. Reset entered 0800F910 and dispatched event 1. Enumeration reached 0800F88A and class teardown 08010514. Class init 080104C0 was then invoked explicitly. After every stage both 0x804 at 2000D230 and all 68 mask bits at 2000E86C remained set. C06 cleared the Hall mask. C03 cleared the music flags and requested events 1 and 8. Do not count on automatic recovery while powered.

With an active synthetic music frame the expanded interrupt path followed by explicit stop and render matched the independent baseline for all 75 mode/brightness combinations, 5,100 logical comparisons. Same bounded instrumentation and uninstrumented controls as above. This compares one rendered logical state, without physical output, USB transport, power cycle or concurrent save verification.

### Hall

C05 and C06 executed through 080118B6. The conversion excerpts start at 0801853A and 08018F64 and call 08017688. Synthetic endpoints were 1000 and 3000, with the full-travel cell seeded to 340. The test stops at the queue boundary 08010D82. Both paths use the same filtered table at 2000D978 and compare with the last reported value at 2000D870 + 2 × (22 × row + column). See 0801856A, 08018638, 08018F88 and 08018FE4. The fast path passes 1 as the final argument, reducing the filter counts at 08017A44. A synthetic W sweep yielded 121, 256, 340, 0 on kind 1 and 48, 121, 174, 212, 256, 289, 315, 338, 340, 0 on kind 2.

- Per producer, all 68 positions queued a press and a release. The web parser matched all 272 entries. Repeating after C06 queued no samples.
- Each isolated producer emitted only one press in 256 identical full-depth evaluations. The mixed sequence emitted a kind 2 press then a kind 1 release. The [test fixture](../tests/fixtures/witmod-hall-mixed.json) uses illustrative timestamps.
- Use both kinds in recorded order for HE replay. Single-channel filtering remains diagnostic. The model cannot distinguish a lost release from a long hold until the recording ends. The 300 ms end grace period is a viewer choice. Do not extrapolate to KZ, physical units, sensor calibration or sustained USB throughput.
