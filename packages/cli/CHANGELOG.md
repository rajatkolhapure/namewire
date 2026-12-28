# namewire

## 0.3.0

### Minor Changes

- e115f04: Sign in to AWS, Google Cloud and Azure with IAM instead of a stored key: `namewire login aws --iam` (or `gcp`, `azure`) uses the identity your `aws`, `gcloud` or `az` command is signed in with, including SSO, roles and managed identities. In CI, set `NAMEWIRE_IAM=aws`.
- e115f04: The MCP server no longer needs a restart after `namewire login`: it reads your accounts again on every call. `detect_project` says which accounts are linked, `plan_connect` needs only a domain when the project shows where it runs, a broken setup is an explained error instead of a dead server, and `apply_plan` answers before clients time out. Embedders: `createServer` and `startMcpServer` now take `session` instead of `kit` and `targetPlugins`.
- e115f04: Once a domain is live, namewire asks if you'd like to star it on GitHub: take me to the page, already done, or don't ask me again. Any answer is remembered, and the reminder line and banner link go away too.

### Patch Changes

- Updated dependencies [e115f04]
- Updated dependencies [e115f04]
  - @rishicds/namewire-core@0.4.0
  - @rishicds/namewire-provider-aws@0.2.0
  - @rishicds/namewire-provider-gcp@0.2.0
  - @rishicds/namewire-provider-azure@0.2.0
  - @rishicds/namewire-mcp@0.3.0
  - @rishicds/namewire-provider-cloudflare@0.1.3
  - @rishicds/namewire-provider-godaddy@0.2.1
  - @rishicds/namewire-provider-hostinger@0.1.3
  - @rishicds/namewire-provider-namecheap@0.1.3
  - @rishicds/namewire-provider-namify@0.1.3
  - @rishicds/namewire-provider-porkbun@0.1.3
  - @rishicds/namewire-provider-spaceship@0.1.3
  - @rishicds/namewire-target-fly@0.1.3
  - @rishicds/namewire-target-netlify@0.1.3
  - @rishicds/namewire-target-railway@0.1.3
  - @rishicds/namewire-target-render@0.1.3
  - @rishicds/namewire-target-server@0.1.3
  - @rishicds/namewire-target-vercel@0.1.3

## 0.2.2

### Patch Changes

- 918cf1a: The anonymous connect count is no longer lost when verification fails or is interrupted: the CLI finishes sending it (at most 2 seconds) before it exits.

## 0.2.1

### Patch Changes

- c434753: A root domain at GoDaddy can now be connected to a platform that needs a CNAME there (Railway, Render and others). namewire connects `www` and forwards the root to it with a 301, shown in the plan, removed on disconnect and restored by undo. GoDaddy forwarding needs your customer number (`GODADDY_SHOPPER_ID` or `namewire login godaddy`).
- ac195eb: The CLI says when a newer version is out, from a once-a-day check of the npm registry. `NO_UPDATE_NOTIFIER=1` turns it off.
- Updated dependencies [c434753]
  - @rishicds/namewire-core@0.3.0
  - @rishicds/namewire-provider-godaddy@0.2.0
  - @rishicds/namewire-mcp@0.2.1
  - @rishicds/namewire-provider-aws@0.1.2
  - @rishicds/namewire-provider-azure@0.1.2
  - @rishicds/namewire-provider-cloudflare@0.1.2
  - @rishicds/namewire-provider-gcp@0.1.2
  - @rishicds/namewire-provider-hostinger@0.1.2
  - @rishicds/namewire-provider-namecheap@0.1.2
  - @rishicds/namewire-provider-namify@0.1.2
  - @rishicds/namewire-provider-porkbun@0.1.2
  - @rishicds/namewire-provider-spaceship@0.1.2
  - @rishicds/namewire-target-fly@0.1.2
  - @rishicds/namewire-target-netlify@0.1.2
  - @rishicds/namewire-target-railway@0.1.2
  - @rishicds/namewire-target-render@0.1.2
  - @rishicds/namewire-target-server@0.1.2
  - @rishicds/namewire-target-vercel@0.1.2

## 0.2.0

### Minor Changes

- 6462f4d: The CLI opens with a banner. The CLI and MCP server now count finished connects with one anonymous ping (no domain, no ID); `NAMEWIRE_TELEMETRY=0` or `DO_NOT_TRACK=1` turns it off.

### Patch Changes

- d02a733: The GitHub star ask is now a clickable link: a terminal hyperlink in the CLI (banner and exit line), and a markdown link in the MCP server's footer.
- Updated dependencies [d02a733]
- Updated dependencies [872aa79]
- Updated dependencies [6462f4d]
  - @rishicds/namewire-mcp@0.2.0
  - @rishicds/namewire-core@0.2.0
  - @rishicds/namewire-provider-aws@0.1.1
  - @rishicds/namewire-provider-azure@0.1.1
  - @rishicds/namewire-provider-cloudflare@0.1.1
  - @rishicds/namewire-provider-gcp@0.1.1
  - @rishicds/namewire-provider-godaddy@0.1.1
  - @rishicds/namewire-provider-hostinger@0.1.1
  - @rishicds/namewire-provider-namecheap@0.1.1
  - @rishicds/namewire-provider-namify@0.1.1
  - @rishicds/namewire-provider-porkbun@0.1.1
  - @rishicds/namewire-provider-spaceship@0.1.1
  - @rishicds/namewire-target-fly@0.1.1
  - @rishicds/namewire-target-netlify@0.1.1
  - @rishicds/namewire-target-railway@0.1.1
  - @rishicds/namewire-target-render@0.1.1
  - @rishicds/namewire-target-server@0.1.1
  - @rishicds/namewire-target-vercel@0.1.1
