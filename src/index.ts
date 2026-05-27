#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerHubspotTools } from "./tools/hubspot.js";
import { registerWooTools } from "./tools/woo.js";
import { registerTrackerTools } from "./tools/tracker.js";

async function main(): Promise<void> {
  const server = new McpServer({
    name: "pob-safety-mcp",
    version: "0.1.0",
  });

  registerHubspotTools(server);
  registerWooTools(server);
  registerTrackerTools(server);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[pob-safety-mcp] ready on stdio");
}

main().catch((err) => {
  console.error("[pob-safety-mcp] fatal:", err);
  process.exit(1);
});
