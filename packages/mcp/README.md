# @rishicds/namewire-mcp

namewire's engine as MCP tools, for AI agents. Usually run through the CLI. The easiest install is to paste [this prompt](https://namewire.rishipaul.com/docs#mcp) into your agent; by hand:

```json
{ "mcpServers": { "namewire": { "command": "npx", "args": ["-y", "namewire@latest", "mcp"] } } }
```

| Tool                 |           Writes?            | What it does                                                          |
| -------------------- | :--------------------------: | --------------------------------------------------------------------- |
| `detect_project`     |              No              | Where the project in a folder is deployed, and which accounts are linked |
| `plan_connect`       |              No              | A plan ID plus the exact changes, to show the user                    |
| `apply_plan`         | **Yes** (marked destructive) | Applies an approved plan by ID; refused if DNS changed since planning |
| `status`             |              No              | DNS, HTTPS, drift and expiry for managed domains                      |
| `check_availability` |              No              | Is a name available, roughly what it costs                            |

Nameserver changes, transfers, migrations and registration are never exposed. Errors come back as tool results with the same code and plain-English fix the CLI prints.

`plan_connect` needs only a domain when the project's files show where it is deployed. Accounts are read again on every call, so linking one with `npx namewire login` needs no restart.

Embedding it: `startMcpServer({ session, cwd, version })` serves stdio; `createServer(...)` returns the `McpServer` for other transports. `session()` runs on every tool call and returns `{ kit, targetPlugins, accounts }`.

Usage count: when `apply_plan` finishes a connect, the server sends one anonymous ping (`{"via":"mcp"}`, no domain or ID). `NAMEWIRE_TELEMETRY=0` or `DO_NOT_TRACK=1` in the server's environment turns it off.
