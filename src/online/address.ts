/**
 * What an address of the app can carry after its #. A browser never sends that part: neither to the server and its logs,
 * nor to another site that one goes to from the page.
 */

const read = (name: string, hash: string): string | null => new URLSearchParams(hash.replace(/^#/, '')).get(name) || null
const write = (name: string, secret: string, page: string) => {
  const address = new URL(page)
  address.search = ''
  address.hash = new URLSearchParams({ [name]: secret }).toString()
  return address.href
}

/** The secret of a link for a client, or null when the address is that of the app. */
export const linkIn = (hash: string) => read('lien', hash)
export const invitationIn = (hash: string) => read('invitation', hash)

export const linkAddress = (token: string, page: string) => write('lien', token, page)
export const invitationAddress = (code: string, page: string) => write('invitation', code, page)
