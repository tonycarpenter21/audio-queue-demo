/**
 * Sending diagnostics to the computer running `npm run phone`, which saves each report under
 * qa-reports/ (see scripts/e2e/server.js).
 */
import audioqPackage from 'audioq/package.json';

/** What became of a report that was sent: a line to show, and whether it was saved. */
export interface Saved {
  message: string;
  ok: boolean;
}

/** Wraps a report body with what identifies the device and build. */
const withDeviceInfo = (body: object): object => ({
  audioqVersion: audioqPackage.version,
  createdAt: new Date().toISOString(),
  maxTouchPoints: navigator.maxTouchPoints,
  page: window.location.href,
  userAgent: navigator.userAgent,
  ...body
});

/** Posts a report to the phone server. */
export const postReport = async (body: object): Promise<Saved> => {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}__qa`, {
      body: JSON.stringify(withDeviceInfo(body), null, 2),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST'
    });
    if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
    return { message: `Saved on your computer: ${await response.text()}`, ok: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    return { message: `Could not save (${reason}). Serve the demo with npm run phone.`, ok: false };
  }
};

/** Saves a report as a file on the device itself, for when there is no computer to send it to. */
export const downloadReport = (body: object, fileName: string): void => {
  const blob = new Blob([JSON.stringify(withDeviceInfo(body), null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
};
