import { WITMOD_USB } from '../../keyboard/registry/models/witmod';

const { vendorId, productId, usagePage, usage } = WITMOD_USB;

/** The vendor `0xFF1B:0x91` collection this driver is allowed to open. */
export const witmodFilter = { vendorId, productId, usagePage, usage };

type Candidate = {
  vendorId: number;
  productId: number;
  collections?: { usagePage?: number; usage?: number }[];
};

export function isWitmodCandidate(device: Candidate) {
  return (
    device.vendorId === vendorId &&
    device.productId === productId &&
    !!device.collections?.some(c => c.usagePage === usagePage && c.usage === usage)
  );
}
