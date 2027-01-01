import { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createConnector } from '../server/connector/connector'
import { claudeAnswer } from '../server/connector/door'
import type { Store } from '../server/store'
import type { Command, Project } from '../src/core/types'
import type { Opened } from '../src/online/types'
import type { SheetState, Work } from '../src/reading/exchange'
import { MINUTE, put, signedIn } from './server-kit'

/** The connector with the real server of the projects, and the real client of the protocol in the place of Claude. */

export const ADDRESS = 'https://app.example.org/mcp'

function createStore(): Store {
  const database = new DatabaseSync(':memory:')
  return {
    all: <Row>(query: string, ...values: (string | number | null | ArrayBuffer)[]) =>
      database.prepare(query).all(...values.map((value) => (value instanceof ArrayBuffer ? new Uint8Array(value) : value))) as Row[],
    together(work) {
      const done = work()
      return done
    },
  }
}

/** A tiny picture, different for each number. */
export const pictureNumber = (n: number) => Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, n])

export async function connected(project: Project) {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, project)
  const connector = createConnector({ store: createStore(), now: server.now, online: server.online })
  const props = await connector.connect('Claude')

  /** What Cloudflare and its OAuth library do around it: a token that they accepted becomes `props`. */
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => claudeAnswer(new Request(input, init), (text) => connector.answer(props, text))

  async function claude() {
    const client = new Client({ name: 'claude-of-the-tests', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(ADDRESS), { fetch: fetch as typeof globalThis.fetch }))
    const use = async (name: string, given: Record<string, unknown>) => {
      const { content, isError } = await client.callTool({ name, arguments: given }) as { content: Array<{ type: string; text?: string; data?: string }>; isError?: boolean }
      return { text: content.flatMap(({ text }) => text ?? []).join('\n'), picture: content.find(({ data }) => data)?.data, isRefused: isError === true }
    }
    return { client, use }
  }

  return {
    server, iPad, id, connector, fetch, claude, props,
    async project(): Promise<Project> { return (await iPad.ask<Opened>(`GET /api/projects/${id}`)).project },
    steps: async () => (await iPad.ask<Opened>(`GET /api/projects/${id}`)).steps,
    async change(label: string, operation: { do: 'run'; commands: Command[] } | { do: 'undo' }) {
      const { version } = await iPad.ask<Opened>(`GET /api/projects/${id}`)
      return iPad.ask(`POST /api/projects/${id}/changes`, { id: crypto.randomUUID(), base: version, operation: operation.do === 'run' ? { ...operation, label } : operation })
    },
    /** What the app does before it shows the line. */
    async prepare(sheets: Record<string, SheetState['parts']>): Promise<Work> {
      for (const [sheet, parts] of Object.entries(sheets)) {
        connector.prepare(id, sheet, JSON.stringify({ parts }))
        parts.forEach((_, n) => connector.putPicture(id, sheet, n, pictureNumber(n).buffer))
      }
      return connector.start(id, JSON.stringify({ kind: 'read', sheets: Object.keys(sheets) }))
    },
    askForChange: () => connector.start(id, JSON.stringify({ kind: 'change' })),
  }
}

export { MINUTE }
