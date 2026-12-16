# WIN60 SE support

OpenAula uses the HP application protocol through WebHID. The Windows service can take exclusive ownership of the same vendor HID interface for Custom RGB and Hall telemetry. AULA HUB remains the firmware updater.

## Identity and evidence

| Field | Value |
| --- | --- |
| Model | AULA WIN60 SE, 61 switches and 65 LEDs on a 5 × 14 matrix |
| Application interface | USB `38A6:291A`, HID usage `FF00:0001`, unnumbered 64-byte reports |
| SYNC identity | `0204010440000000`, application state `1` or `2` |
| Firmware for writes and live beta | `0.1.0.1`, `C002P004_WIN60SE_AppPacket_v0.1.0.1_20260929_a.bin` |
| Firmware SHA-256 | `99fa9df5f59ce752ab1bdf208f6144c1b5c2dcc4455bbdd69831d57285a4db9b` |

The firmware dispatcher ran offline in Unicorn RV32 with seeded RAM, intercepted HID output and mocked MMIO where needed. The public AULA HUB assets provided matrix geometry, key codes and mode IDs. The PhotonLink SDK served as a reference for request fields. [AULA HUB](https://hub.aulacn.com/) · [Lighting catalog](https://hub.aulacn.com/assets/HOQN05A_.js)

## P0–P5 · Configuration

- The main workspace supports four profile slots, the base layer and three Fn layers. Core updates check the selected slot and read back changed fields.
- The configuration covers standard remaps, macros, actuation, Rapid Trigger, supported dead zones, profile names, polling rate, Windows/Mac mode, Win lock, calibration and 20 onboard lighting presets. The previews approximate the onboard lighting. The Advanced Keys editor covers DKS, MPT, MT, SOCD, TGL, END, RS, SnapFlex, SnapTap, DKP and DKSH.
- Writes require firmware 0.1.0.1. Other firmware with the expected application identity can use read-only mode. The WIN60 V2 PID `291B` and bootloader states are excluded.
- Trigger edits preserve the installed switch parameters. Exposing the switch picker requires the variant-specific OEM axis catalog. Factory reset stays in AULA HUB while reset persistence and calibration retention are unverified. Remap and advanced action editors preserve unsupported OEM bindings when loading profiles.

## P6–P7 · Custom RGB and Hall beta

- Hall uses row reads for travel, ADC and digital press state through `04/08`, `04/04` and `04/0A`. A sweep exposes 61 physical switches and refreshes ADC every fourth sweep during steady state.
- Custom RGB and web GIF playback use volatile area 0 updates through `06/06` with the checked `05/02` LED layout. The initial frame must pass readback across pages of 19, 19, 19 and 8 LEDs. The dispatcher left the flash-save flags clear and relinquished the RGB override after 3,000 ticks without a new frame. Live streaming requires onboard lighting to be enabled.
- The web driver serializes RGB and Hall transactions. The Windows service verifies the board and firmware again, then restricts its exclusive handle to Hall and volatile RGB operations. Stopping background mode releases the handle for browser configuration. The web GIF decoder runs locally on supported browsers. [ImageDecoder browser support](https://developer.mozilla.org/en-US/docs/Web/API/ImageDecoder#browser_compatibility)

## P8 · Bench validation and optional integrations

1. Confirm Windows HID report lengths and the handshake on a retail board with firmware 0.1.0.1. Exercise unplug, sleep, reconnect and handoff between the browser and service.
2. Check profile and onboard RGB persistence after removing power. Check calibration and USB re-enumeration after switching polling rates. Exercise the five Space LEDs individually and time the fallback to onboard lighting after stopping the app or service.
3. Measure Hall sweep latency and jitter alongside RGB traffic. Verify physical key travel and pressed transitions. Gamepad remains gated pending measured latency and neutral output on release, disconnect and sleep with ViGEm installed.
4. Verify sustained volatile RGB output alongside audio capture and confirm fallback on hardware before enabling Rhythm Sync for this model.
