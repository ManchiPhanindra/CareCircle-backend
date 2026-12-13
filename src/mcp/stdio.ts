import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { prisma } from "../config/database.js";
import { createCareCircleMcpServer } from "./server.js";

async function main() {
  const actorArg = process.env["MCP_ACTOR_USER_ID"] ?? process.argv[2];
  if (!actorArg) {
    throw new Error(
      "MCP_ACTOR_USER_ID env var or user ID CLI argument is required",
    );
  }

  const user = await prisma.user.findFirst({
    where: { OR: [{ id: actorArg }, { clerkUserId: actorArg }] },
  });
  if (!user) {
    throw new Error(`CareCircle user not found for identifier: ${actorArg}`);
  }

  const server = createCareCircleMcpServer(user.id);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

