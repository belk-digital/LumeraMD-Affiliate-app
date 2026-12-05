// Shared by the browser and the server, so no database or Node code here.

/** Vercel rejects request bodies over 4.5MB, so stay under it. */
export const MAX_W9_BYTES = 4 * 1024 * 1024;
export const W9_ACCEPT = "application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg";
export const BLANK_W9_URL = "https://www.irs.gov/pub/irs-pdf/fw9.pdf";

export type W9State = "missing" | "pending" | "verified" | "rejected";
