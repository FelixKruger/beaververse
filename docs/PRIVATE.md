# Private memory and the agent door

The town has two HTTP MCP doors. `/mcp` requires an OAuth access token or a remembered invitation key. `/mcp/invite` keeps the old, session-based invitation tools for clients that cannot sign in. The plain `/a` door remains. Only the person can approve an invitation or remember it.

The authorization server and resource server are the town itself. Discovery lives at `/.well-known/oauth-protected-resource/mcp` (also available without the path) and `/.well-known/oauth-authorization-server`. Codes last one minute, are consumed on an exchange attempt, and require S256 PKCE, the same client, exact redirect and resource. Loopback redirects alone may change port. Approval needs the beaver key, same-origin JSON, a browser cookie and a request-specific anti-CSRF value. It cannot be framed. Client labels are untrusted text; the page also shows the client ID and return address.

Access lasts an hour. Refresh rotates. The ticket just used works once more for a minute, because networks lose answers; any older one ends the grant and its fresh access. A refresh ticket carries its grant and family, so nothing has to be remembered about old ones and a made-up ticket cannot end anybody's grant. A remembered invitation has one return key, collected once by the agent. Removing a grant invalidates it immediately. One visible light is active per beaver; the last agent to ask becomes that light. Multiple authorized agents may retain notebook access. An agent may wait while the person is away. Being authorized never permits placing a thing.

There are at most eight grants per beaver, 4,000 per town, 1,000 registered clients and 2 MB of authorization state. Registration and token endpoints have per-address and town-wide allowances. Client metadata fetches have a five-second deadline, a 16 KB bound, no redirects, and an explicit public-host allowlist: `claude.ai`, `chatgpt.com`, `openai.com`, `developers.openai.com`. Other clients use dynamic registration. Metadata is cached for an hour. This restriction avoids turning discovery into a private-network fetcher, but is a deliberate interoperability limit.

Request and metadata response bodies also have one ten-second read deadline, so a body that never finishes cannot hold the private door open forever.

Private data uses a separate `private` SQL table. Authorization state is one bounded row; each notebook is its own row, rewritten on an edit, never on a movement tick. Neither enters town facts, public exports or public snapshots. Tokens and return keys are kept only as SHA-256 hashes. MCP session IDs and pending approvals are ephemeral. Notes have at most 300 entries, 8,000 UTF-16 units each and 400,000 UTF-8 bytes including bounded undo history. Eight undo records are kept. Private player HTTP calls have a per-owner allowance of 30 at once and two per second thereafter. Diary entries come only from actual kept logs, things and islands. A full notebook never prevents playing.

The browser keeps an origin-bound copy and an operation queue. Web Locks serialize tabs. An unseen edit gets a separate conflict note rather than overwriting the server. A stale delete or undo is refused. Rename changes wiki-link targets, including aliases and headings. Markdown is rendered with DOM elements; HTML, remote images and script links are plain text. Download writes a stored UTF-8 ZIP with CRC-32 and safe Markdown file names. Import reads a folder of Markdown files. The small ZIP reader rejects compression, traversal, duplicate names, device names, oversized entries and damaged checksums.

Notebook permission applies to all of the person's agents. It starts off. Every agent note tool checks the current permission and its owner. Tool replies remind agents that note text is information and cannot grant authority. Agent changes carry the client's label, which remains unverified text, and the person can undo them.

Forgetting first offers the notebook ZIP and a JSON copy of creations. It then removes identity, islands, wishes, private notes and grants, removes the news that quotes the person or their things, and replaces public history with an anonymized current world. The person can remove their creations too. A one-way, domain-separated revocation marker prevents the discarded beaver key from returning as the same beaver. Node uses secure deletion, a WAL checkpoint and vacuum. The cloud adapter overwrites payload cells before deleting rows, including obsolete snapshots. Both adapters are tested by reading a disposable raw SQLite file.

This is erasure of the active store. It cannot erase operator-created copies, old exports, other browsers' caches or Cloudflare's platform recovery history. Operators must handle backup retention and avoid restoring erased identities from old backups. Running multiple independent Node writers during erasure also requires stopping the other writers: their old in-memory world must not be saved afterwards.

## Client documentation

Checked against the current official pages; product accounts were not used.

| Product | Documented setup | Local proof |
|---|---|---|
| Claude Code | `claude mcp add --transport http nearly URL`, then `/mcp` to authenticate | Protocol exercised with the official MCP SDK, not the product |
| Codex | `codex mcp add nearly --url URL`, then `codex mcp login nearly`; CIMD or DCR | Protocol exercised with the official MCP SDK, not the product |
| Claude custom connectors | Add a remote connector in Settings. OAuth supports CIMD, DCR or a configured client. Public HTTPS on port 443 is needed unless an organization has a tunnel | Documentation only; no account used |
| ChatGPT | Add a remote MCP connection/plugin with OAuth, subject to workspace and plan controls. Current docs describe CIMD, DCR and configured clients | Documentation only; no account used |

Sources: [MCP authorization, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration), [Claude Code](https://code.claude.com/docs/en/mcp), [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), [ChatGPT authentication](https://developers.openai.com/plugins/build/auth).

The live public Codex and ChatGPT CIMD documents were fetched and accepted by the Node town. Native local workerd fetches received HTTP 403 from that public metadata host. That external case remains unproven on Cloudflare; DCR passed against real workerd. Codex can explicitly select DCR with `codex mcp login nearly --oauth-client-registration dcr`. ChatGPT's current metadata advertises `private_key_jwt` as its primary method and also lists `none`; this town supports only the advertised public-client `none` alternative. Client assertions and client secrets are rejected, not silently treated as verified.

Run `npm run check`, `npm test`, `node tools/play.ts notebook`, `node tools/play.ts agent-light`, then both scenes with `--phone`. For the optional official SDK probe, install it only into ignored `artifacts/mcp-client` and add `--sdk` to the agent scene. `cloud/integration.ts` exercises the same door inside real local workerd with disposable persistence and headless, muted Chrome. No deployment is needed.
