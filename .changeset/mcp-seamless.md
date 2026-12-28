---
"@rishicds/namewire-mcp": minor
"namewire": minor
---

The MCP server no longer needs a restart after `namewire login`: it reads your accounts again on every call. `detect_project` says which accounts are linked, `plan_connect` needs only a domain when the project shows where it runs, a broken setup is an explained error instead of a dead server, and `apply_plan` answers before clients time out. Embedders: `createServer` and `startMcpServer` now take `session` instead of `kit` and `targetPlugins`.
