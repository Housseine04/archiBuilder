# Reading sheets with the architect's own Claude: what is certain

General facts from official pages, read on 1 January 2027 unless another date is given. Anything not listed here was not found on an official page. Check the pages again before each release: several parts are in beta or "research preview".

## Who can connect

- A custom connector is a remote MCP server. It works on the plans Free, Pro, Max, Ultra, Team and Enterprise. "Free users are limited to one custom connector." [Custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- The computers of Anthropic call the server, not the device of the user. The server must be on the public internet, on port 443, reachable by IPv4. Same page.
- It is added once from the web or from Claude Desktop. Adding from a phone or a tablet is in beta. Once added, it can be used in the mobile apps. [Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
- This link opens the dialog with the name and the address filled in. The user confirms, and signs in first if needed:
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=NAME&connectorUrl=ENCODED_ADDRESS`. [Directory or custom](https://claude.com/docs/connectors/building/directory-vs-custom)
- Each tool, or each group of tools, is set to always allowed, needs approval, or blocked, on the page of the connector: <https://claude.ai/customize/connectors/yours>. In a conversation, the request for approval offers "Allow once" and "Always allow". [Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
- The same page disconnects or removes it. The settings of its sign-in cannot be edited: it is removed and added again.

## Opening Claude with the request filled in

| Where | Link | State |
| --- | --- | --- |
| Claude Desktop, on macOS, Windows and Linux | `claude://claude.ai/new?q=TEXT`, about 14,000 characters, not sent by itself | documented, [article](https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link) |
| iPhone and iPad | only links to Claude Code, `claude://code…` | documented, [article of 6 May 2026](https://support.claude.com/en/articles/14898120-open-the-claude-mobile-app-with-a-link) |
| Browser, `https://claude.ai/new?q=` | | not documented, so not used |

On the iPad the line is therefore copied, Claude is opened, and the line is pasted.

## The server

- Transport: Streamable HTTP. A result has at most about 150,000 characters on claude.ai and in Claude Desktop, and a call may take 240 seconds. Results may hold text and pictures. How a picture counts towards the 150,000 is not documented: ours stay under 100 kB, which is 133,000 characters once encoded, with one picture in a result. [Building connectors](https://claude.com/docs/connectors/building)
- Protocol: the latest specification is [2026-07-28](https://modelcontextprotocol.io/specification/latest/basic/versioning). Claude's authorization follows the versions 2025-03-26, 2025-06-18 and 2025-11-25. The installed SDK 1.32.3 speaks up to 2025-11-25, and so does our server. A client of the newer version that receives a plain 400 goes back to `initialize`.
- A server must check the `Origin` header, answer 202 to a notification and 405 to a method that it does not offer. [Transport](https://modelcontextprotocol.io/specification/latest/basic/transports/streamable-http)
- Sign-in: OAuth 2.1 with PKCE S256. A request without a token gets 401 and the address of the resource metadata. `resource` must be exactly the address that the user typed. The answer goes back to `https://claude.ai/api/mcp/auth_callback`. Claude names itself with a Client ID Metadata Document when the server announces `client_id_metadata_document_supported: true` and accepts the method `none`. [Authentication](https://claude.com/docs/connectors/building/authentication)
- Discovery and token endpoints must answer within 10 seconds, a refresh within 30. A dead refresh token must be answered with `invalid_grant`. Same page.

## Pictures

- Claude counts ⌈width / 28⌉ × ⌈height / 28⌉ tokens for a picture. The standard models shrink a picture above 1,568 tokens or 1,568 pixels on its longest side; the models with high resolution, from Claude 4.7, above 4,784 tokens or 2,576 pixels. [Vision](https://platform.claude.com/docs/en/build-with-claude/vision)
- A picture within the limits is not resized, so pixel coordinates in the answer are those of the picture that was sent. [Coordinates](https://platform.claude.com/docs/en/build-with-claude/vision-coordinates)
- Pictures under 200 pixels, turned or of low quality may be misread. Same pages.
- Not documented: how the pictures of a connector count towards the allowance of a Free or Pro plan.

## "Directly from the app"

Neither route is built. Both would need the decisions below.

1. **A button starts a scheduled task in the architect's Claude account.** [Scheduled tasks](https://code.claude.com/docs/en/routines) are a research preview, on Pro, Max, Ultra, Team and Enterprise, not on Free. A task can be started by a [POST request](https://platform.claude.com/docs/en/api/claude-code/routines-fire) with its own token, shown once; its text arrives marked as untrusted data. It asks for a GitHub repository, it may stop to ask for permission, and it allows 30 starts an hour. The [legal page](https://code.claude.com/docs/en/legal-and-compliance) says that Anthropic "does not permit third-party developers to […] route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users", and that developers may not "collect, store, or intermediate Claude.ai credentials or session tokens". Whether the token of one task is such a credential is not said. **Anthropic has to answer this before it is built.**
2. **A page inside the architect's Claude account.** [Artifacts](https://code.claude.com/docs/en/artifacts) can call the connectors of the person who looks at them, after approval, on every plan except Free. The page cannot load pictures or scripts from another address. Whether this works on a phone or an iPad is not stated.

## Hosting, on the free plan of Cloudflare

- A Worker has 10 ms of processor time for each request and 100,000 requests a day. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- A Durable Object has 30 seconds of processor time for each request; the page gives no lower number for the free plan. Readings are therefore turned into changes inside the object, never in the Worker. [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
- KV allows 1,000 writes and 100,000 reads a day. It only holds the tokens: a few writes for each sign-in and for each refresh, about one an hour while Claude is used. [KV limits](https://developers.cloudflare.com/kv/platform/limits/)

## To try with a real account

These were not tried, because they need a real Claude account:

- adding the connector from the prefilled link, on a computer and in the browser of the iPad;
- whether a picture of this size passes through a result, and whether figures 10 pixels high are read;
- what the reading of one sheet takes from a Free and from a Pro allowance;
- how often the approval is asked after "Always allow";
- whether Claude announces itself as described above, and from which address its answer is expected.
