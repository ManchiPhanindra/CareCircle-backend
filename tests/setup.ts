process.env["NODE_ENV"] = "test";
process.env["DATABASE_URL"] =
  process.env["DATABASE_URL"] ||
  "postgresql://test:test@localhost:5432/carecircle_test";
process.env["MCP_SERVICE_TOKEN"] =
  process.env["MCP_SERVICE_TOKEN"] ||
  "test-mcp-service-token-at-least-32-chars";
process.env["APP_BASE_URL"] = "http://localhost:3000";

