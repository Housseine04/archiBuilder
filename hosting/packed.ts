import { brotliCompressSync, constants } from 'node:zlib'

/** A file as it is sent: Brotli at its best, which a server that compresses while it answers never takes the time for. */
export const packed = (plain: Uint8Array): Buffer =>
  brotliCompressSync(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length } })
