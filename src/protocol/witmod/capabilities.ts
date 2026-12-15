// HE 3.14.30 offline evidence only. KZ uses the layout, not these firmware claims.
export const witmodCapabilities = {
  rgb: { staticBanks: 2, flashBacked: true, stream: false, sideStream: false },
  hall: { offlineDecode: true, live: false, frequencyHz: null },
  hardwareVerified: false
} as const;
