import { offlineBoards } from '../../keyboard/registry/models/witmod';

const { vendorId, productId, usagePage, usage } = offlineBoards[0].usb;
export const witmodFilter = { vendorId, productId, usagePage, usage };

type Candidate = {
  vendorId: number;
  productId: number;
  collections?: { usagePage?: number; usage?: number }[];
};

// Shared across models. This only offers a preview, never authorizes a driver.
export function isWitmodCandidate(device: Candidate) {
  return (
    device.vendorId === vendorId &&
    device.productId === productId &&
    !!device.collections?.some(c => c.usagePage === usagePage && c.usage === usage)
  );
}

export const previewEvent = 'openaula:witmod-preview';
export function offerPreview(devices: Candidate[]) {
  if (!devices.some(isWitmodCandidate)) return false;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(previewEvent));
  return true;
}

export function watchCandidates(show: () => void) {
  const hid = (
    navigator as Navigator & {
      hid?: EventTarget & { getDevices(): Promise<Candidate[]> };
    }
  ).hid;
  let active = true;
  const onPlug = (event: Event) => {
    if (isWitmodCandidate((event as Event & { device: Candidate }).device)) show();
  };
  window.addEventListener(previewEvent, show);
  hid?.addEventListener?.('connect', onPlug);
  void hid
    ?.getDevices()
    .then(devices => {
      if (active && devices.some(isWitmodCandidate)) show();
    })
    .catch(() => {});
  return () => {
    active = false;
    window.removeEventListener(previewEvent, show);
    hid?.removeEventListener?.('connect', onPlug);
  };
}
