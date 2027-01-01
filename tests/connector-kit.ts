import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Entry } from '../server/connector/connector'
import { claudeAnswer } from '../server/connector/door'
import { printOf } from '../server/secrets'
import type { Command, Project } from '../src/core/types'
import type { Opened } from '../src/online/types'
import type { SheetState, Work } from '../src/reading/exchange'
import { MINUTE, put, signedIn } from './server-kit'

/** The connector with the real server of the projects, and the real client of the protocol in the place of Claude. */

export const ADDRESS = 'https://app.example.org/mcp'

/** A tiny picture, different for each number. */
export const pictureNumber = (n: number) => Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, n])

export async function connected(project: Project) {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, project)
  const connector = server.claude
  const letIn = async () => connector.connect('Claude', await server.online.account.source(await printOf(iPad.cookie!)))
  const props = await letIn()

  /** What Cloudflare and its OAuth library do around it: a token that they accepted becomes `props`. */
  const fetchAs = (entry: Entry) => (input: RequestInfo | URL, init?: RequestInit) => claudeAnswer(new Request(input, init), (text) => connector.answer(entry, text))
  const fetch = fetchAs(props)

  async function claude(entry = props) {
    const client = new Client({ name: 'claude-of-the-tests', version: '1' })
    await client.connect(new StreamableHTTPClientTransport(new URL(ADDRESS), { fetch: fetchAs(entry) as typeof globalThis.fetch }))
    const use = async (name: string, given: Record<string, unknown>) => {
      const { content, isError } = await client.callTool({ name, arguments: given }) as { content: Array<{ type: string; text?: string; data?: string }>; isError?: boolean }
      return { text: content.flatMap(({ text }) => text ?? []).join('\n'), picture: content.find(({ data }) => data)?.data, isRefused: isError === true }
    }
    return { client, use }
  }

  return {
    server, iPad, id, connector, fetch, claude, letIn,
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
