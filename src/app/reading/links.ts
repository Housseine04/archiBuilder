/** The ways into Claude that Anthropic documents: see docs/claude-connection.md. */

const NAME = 'archiBuilder'

/** The window that adds a connector, already filled in. The architect still confirms it. */
export const addAddress = (connector: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${NAME}&connectorUrl=${encodeURIComponent(connector)}`

/** Where the permission of each tool is chosen. */
export const TOOLS_ADDRESS = 'https://claude.ai/customize/connectors/yours'

/** A new conversation. Nothing documented fills it in on an iPad: the line is pasted there. */
export const NEW_ADDRESS = 'https://claude.ai/new'

/** The app of Claude on a computer, with the line already written and not sent. */
export const desktopAddress = (line: string) => `claude://claude.ai/new?q=${encodeURIComponent(line)}`

/** With a mouse, this is a computer. */
export const isComputer = () => matchMedia('(pointer: fine)').matches && navigator.maxTouchPoints < 2
