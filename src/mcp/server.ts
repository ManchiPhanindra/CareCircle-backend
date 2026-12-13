import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  mcpAddAppointmentSchema,
  mcpCreateCarePlanSchema,
  mcpGetAdherenceReportSchema,
  mcpListMedicinesSchema,
  mcpListPeopleSchema,
  mcpLogVitalsSchema,
  mcpUpdateMedicineSchema,
} from "../schemas/mcp.schema.js";
import {
  mcpAddAppointment,
  mcpCreateCarePlan,
  mcpGetAdherenceReport,
  mcpListMedicines,
  mcpListPeople,
  mcpLogVitals,
  mcpUpdateMedicine,
} from "../services/mcp.service.js";

function formatToolResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

/**
 * Builds an authenticated CareCircle MCP Server scoped strictly to a verified acting user ID.
 * No raw database credentials or unrestricted SQL access are exposed.
 */
export function createCareCircleMcpServer(actorUserId: string): McpServer {
  const server = new McpServer({
    name: "carecircle-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "list_people",
    {
      title: "List Care Recipients",
      description:
        "Returns the family members / care recipients you have access to, including their IDs, preferred names (e.g. Dad, Mom), and timezones. Call this first before creating a care plan or logging vitals/appointments.",
      inputSchema: mcpListPeopleSchema,
    },
    async (args) => {
      const result = await mcpListPeople(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "list_medicines",
    {
      title: "List Medicines for a Person",
      description:
        "Lists all medicines (including DRAFT/unverified and ACTIVE) and their schedules for an authorized care recipient.",
      inputSchema: mcpListMedicinesSchema,
    },
    async (args) => {
      const result = await mcpListMedicines(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "create_care_plan",
    {
      title: "Create Draft Care Plan",
      description:
        "Validates a care recipient and structured medicine list, storing them in DRAFT/unverified state until a family member reviews and activates reminders.",
      inputSchema: mcpCreateCarePlanSchema,
    },
    async (args) => {
      const result = await mcpCreateCarePlan(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "update_medicine",
    {
      title: "Update Medicine and Schedule",
      description:
        "Updates medicine details and optionally supersedes its active schedule while preserving historical dose logs.",
      inputSchema: mcpUpdateMedicineSchema,
    },
    async (args) => {
      const result = await mcpUpdateMedicine(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "add_appointment",
    {
      title: "Add Doctor Appointment",
      description: "Adds a scheduled doctor appointment for an authorized care recipient.",
      inputSchema: mcpAddAppointmentSchema,
    },
    async (args) => {
      const result = await mcpAddAppointment(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "log_vitals",
    {
      title: "Log Health Vitals",
      description: "Records health measurements with units and timestamps for an authorized care recipient.",
      inputSchema: mcpLogVitalsSchema,
    },
    async (args) => {
      const result = await mcpLogVitals(actorUserId, args);
      return formatToolResult(result);
    },
  );

  server.registerTool(
    "get_adherence_report",
    {
      title: "Get Medication Adherence Report",
      description: "Returns medication adherence statistics for a specified care recipient and period.",
      inputSchema: mcpGetAdherenceReportSchema,
    },
    async (args) => {
      const result = await mcpGetAdherenceReport(actorUserId, args);
      return formatToolResult(result);
    },
  );

  return server;
}

