import type { Store } from '../store'

/** Where the bytes are. Only this would change with another storage, such as R2. */
export interface Pieces {
  write(file: string, n: number, bytes: ArrayBuffer): Promise<void>
  read(file: string, n: number): Promise<Uint8Array<ArrayBuffer>>
  remove(file: string): Promise<void>
}

export function createPieces(store: Store): Pieces {
  store.all('CREATE TABLE IF NOT EXISTS pieces (file TEXT, n INTEGER, bytes BLOB, PRIMARY KEY (file, n))')
  return {
    async write(file, n, bytes) { store.all('INSERT OR REPLACE INTO pieces VALUES (?, ?, ?)', file, n, bytes) },
    async read(file, n) {
      const [row] = store.all<{ bytes: ArrayBuffer }>('SELECT bytes FROM pieces WHERE file = ? AND n = ?', file, n)
      if (!row) throw new Error('A piece is missing')
      return new Uint8Array(row.bytes)
    },
    async remove(file) { store.all('DELETE FROM pieces WHERE file = ?', file) },
  }
}
