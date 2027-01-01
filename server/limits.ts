/** Limits of the service, in bytes and milliseconds. They are not values of a building. */

const KB = 1024
const MB = 1024 * KB
export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE

/** A change, or a project that comes from the device. 1200 elements weigh about 0.35 MB. The worker reads it, and has 10 ms. */
export const LARGEST_TEXT = 5 * MB
/** Every other request. */
export const LARGEST_REQUEST = 64 * KB
export const LARGEST_VIEWS = 1 * MB

/** Below the largest row of the database, and sent again in a few seconds when the connection drops. */
export const PIECE = 1 * MB
export const LARGEST_FILE = 100 * MB
/** One object holds 1 GB on the free plan, and the account 5 GB. The rest is left to the projects themselves. */
export const PROJECT_FILES = 900 * MB
export const ALL_FILES = 4 * KB * MB
/** How long an upload that stopped can be resumed. */
export const UPLOAD_KEPT = 7 * DAY

/** How long a deleted project can be taken back. */
export const KEEPING = 30 * DAY

/** How long the browser has to answer with a passkey. */
export const CHALLENGE = 5 * MINUTE
/** How long after its passkey a session may add a device, renew the codes or hand over. */
export const PROVED = 10 * MINUTE
export const SESSION_IDLE = 60 * DAY
export const DEVICE_INVITATION = 15 * MINUTE
export const HANDOVER_INVITATION = 7 * DAY
/** Wrong attempts from one place, then a pause. Other places are not concerned. */
export const ATTEMPTS = { count: 10, pause: 10 * MINUTE }

export const sizeText = (bytes: number) =>
  bytes >= 1024 * MB ? `${(bytes / 1024 / MB).toFixed(1).replace('.', ',')} Go` : `${Math.ceil(bytes / MB)} Mo`
