// Browser evidence for HE firmware 3.14.30 only. KZ uses the layout, not these claims.
export const witmodCapabilities = {
  rgb: { staticBanks: 2, flashBacked: true, stream: false, sideStream: false },
  // `live` marks the Hall test stream implemented in `liveHall.ts`; the cadence is
  // not measured, so `frequencyHz` stays null.
  hall: { offlineDecode: true, live: true, frequencyHz: null },
  hardwareVerified: false
} as const;
