import { startMcpServer } from '@rishicds/namewire-mcp'
import { defineCommand } from 'citty'
import { createRuntime, isTarget } from '../runtime.ts'
import { readGlobalConfig, writeGlobalConfig } from '../settings.ts'
import { starSettled } from '../ui.ts'
import { VERSION } from '../version.ts'

export default defineCommand({
  meta: { name: 'mcp', description: 'Run the MCP server on stdio, for AI agents (Claude Code, Cursor, …)' },
  run() {
    // Claude Code says which project it has open; other clients start the server in it.
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd()
    // stdout belongs to the protocol: nothing else may print to it from here on.
    startMcpServer({
      cwd,
      version: VERSION,
      session: async () => {
        const rt = await createRuntime(cwd)
        return {
          kit: rt.kit,
          targetPlugins: rt.plugins.filter(isTarget),
          accounts: rt.connected.filter((x) => x.credentials.length > 0),
        }
      },
      shouldAskForStar: async () => {
        if (starSettled()) return false
        await writeGlobalConfig({ ...(await readGlobalConfig()), starAnswered: true })
        return true
      },
    })
  },
})
