import { TOOLS, type Result } from './tools'

/**
 * The Model Context Protocol over HTTP, as Claude speaks it: one message in, one answer out, and nothing kept between two of them.
 * https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
 */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
/** Of JSON-RPC. */
const ERRORS = { notJson: -32700, notRequest: -32600, notMethod: -32601, notArguments: -32602 } as const

const INSTRUCTIONS = "archiBuilder : les plans et le projet de l'architecte. Il donne une ligne avec un code : commence par get_work avec ce code."

/** `body` is null when there is nothing to answer. */
export interface Answer {
  status: 200 | 202 | 400
  body: string | null
}

/** Whether a version written in the header of a request is one of those spoken here. Without it, the oldest one is meant. */
export const isSpoken = (version: string | null) => version === null || VERSIONS.includes(version)

export async function answerTo(text: string, call: (name: unknown, given: unknown) => Promise<Result | null>): Promise<Answer> {
  let message: unknown
  try {
    message = JSON.parse(text)
  } catch {
    return failure(400, null, ERRORS.notJson, 'Not JSON')
  }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return failure(400, null, ERRORS.notRequest, 'One message at a time')
  const { jsonrpc, id, method, params } = message as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> }
  if (jsonrpc !== '2.0') return failure(400, null, ERRORS.notRequest, 'Not JSON-RPC 2.0')
  // A notification, or an answer to something that was never asked.
  if (id === undefined || id === null || typeof method !== 'string') return { status: 202, body: null }
  if (typeof id !== 'string' && typeof id !== 'number') return failure(400, null, ERRORS.notRequest, 'Not an identifier')
  const success = (result: unknown): Answer => ({ status: 200, body: JSON.stringify({ jsonrpc: '2.0', id, result }) })
  switch (method) {
    case 'initialize': {
      const wanted = params?.protocolVersion
      return success({
        protocolVersion: VERSIONS.find((version) => version === wanted) ?? VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'archibuilder', title: 'archiBuilder', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return success({})
    case 'tools/list':
      return success({ tools: TOOLS })
    case 'tools/call': {
      const result = await call(params?.name, params?.arguments)
      return result ? success(result) : failure(200, id, ERRORS.notArguments, 'Unknown tool')
    }
    default:
      return failure(200, id, ERRORS.notMethod, 'Unknown method')
  }
}

const failure = (status: 200 | 400, id: string | number | null, code: number, message: string): Answer =>
  ({ status, body: JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) })
