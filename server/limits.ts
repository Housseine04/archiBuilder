/** Limits of the service, in bytes and milliseconds. They are not values of a building. */

const KB = 1024
const MB = 1024 * KB
export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE

/** A change, or a project that comes from the device. 1200 elements weigh about 0.35 MB. The worker reads it, and has 10 ms. */
export const LARGEST_TEXT = 5 * MB
/** Every other request. */
export const LARGEST_REQUEST = 64 * KB
/** What Claude sends to have its tokens, well under 2 KB. Anybody can send it, and it is read in a time that grows with the square of its fields. */
export const LARGEST_FORM = 4 * KB
/** One message of Claude, or the lines of a sheet that the architect pastes. */
export const LARGEST_READING = 256 * KB
export const LARGEST_VIEWS = 1 * MB
/** Everything that the architect keeps for every project, and what one device says of it at once. The logo of a style takes a third of it. */
export const LARGEST_LIBRARY = 1 * MB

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
/** How long after its passkey a session may add a device, let Claude in, renew the codes or hand over. */
export const PROVED = 10 * MINUTE
export const SESSION_IDLE = 60 * DAY
export const DEVICE_INVITATION = 15 * MINUTE
export const HANDOVER_INVITATION = 7 * DAY
/** Wrong attempts from one place, or from one connection of Claude, then a pause. The others are not concerned. */
export const ATTEMPTS = { count: 10, pause: 10 * MINUTE }

/** What Claude saves with one line that the architect copied. A whole project read and changed takes some tens, and each of them is written for good. */
export const SAVES = 200

export const sizeText = (bytes: number) =>
  bytes >= 1024 * MB ? `${(bytes / 1024 / MB).toFixed(1).replace('.', ',')} Go` : `${Math.ceil(bytes / MB)} Mo`
