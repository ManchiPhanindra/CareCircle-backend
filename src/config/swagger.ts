import type { Express } from "express";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import {
  createAppointmentSchema,
  updateAppointmentSchema,
} from "../schemas/appointment.schema.js";
import {
  createContactSchema,
  updateContactSchema,
} from "../schemas/contact.schema.js";
import {
  confirmDoseBodySchema,
  skipDoseBodySchema,
} from "../schemas/dose.schema.js";
import {
  mcpAddAppointmentSchema,
  mcpCreateCarePlanSchema,
  mcpGetAdherenceReportSchema,
  mcpLogVitalsSchema,
  mcpUpdateMedicineSchema,
} from "../schemas/mcp.schema.js";
import {
  createMedicineSchema,
  updateMedicineSchema,
} from "../schemas/medicine.schema.js";
import { createParentAccessTokenSchema } from "../schemas/parent-access.schema.js";
import {
  createPersonSchema,
  updatePersonSchema,
} from "../schemas/people.schema.js";
import {
  createRefillSchema,
  updateRefillSchema,
} from "../schemas/refill.schema.js";
import {
  createScheduleSchema,
  updateScheduleSchema,
} from "../schemas/schedule.schema.js";
import { updateUserProfileSchema } from "../schemas/user.schema.js";
import { createVitalRecordSchema } from "../schemas/vitals.schema.js";

function toSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  delete json["$schema"];
  return json;
}

const errorResponses = {
  "400": {
    description: "Bad Request / Validation Error",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
  "401": {
    description: "Unauthorized — invalid or missing credentials",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
  "403": {
    description: "Forbidden — insufficient role or family membership permissions",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
  "404": {
    description: "Resource not found",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
  "422": {
    description: "Unprocessable Entity — schema validation failure",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
  "429": {
    description: "Too Many Requests",
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiError" },
      },
    },
  },
};

function okResponse(description: string, example?: unknown) {
  return {
    description,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ApiSuccess" },
        ...(example !== undefined ? { example } : {}),
      },
    },
  };
}

function jsonBody(schemaRef: string, example?: unknown) {
  return {
    required: true,
    content: {
      "application/json": {
        schema: { $ref: `#/components/schemas/${schemaRef}` },
        ...(example !== undefined ? { example } : {}),
      },
    },
  };
}

function pathParam(name: string, description: string) {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: { type: "string" },
  };
}

const clerkAuth = [{ ClerkBearerAuth: [] }];
const mcpAuth = [{ McpServiceToken: [], McpActorHeader: [] }];

export function buildOpenApiSpec() {
  return {
    openapi: "3.1.0",
    info: {
      title: "CareCircle Backend API",
      version: "1.0.0",
      description:
        "Family medicine management, scheduling, adherence tracking, parent confirmation, and MCP integration API for CareCircle. CareCircle is a medicine reminder and tracking system and does not provide medical advice or diagnosis.",
    },
    servers: [
      { url: "/api/v1", description: "CareCircle REST API v1" },
    ],
    tags: [
      { name: "Health" },
      { name: "Users" },
      { name: "People" },
      { name: "Family Contacts" },
      { name: "Medicines" },
      { name: "Schedules" },
      { name: "Doses" },
      { name: "Appointments" },
      { name: "Vitals" },
      { name: "Reports" },
      { name: "Refills" },
      { name: "Parent Access" },
      { name: "MCP" },
    ],
    components: {
      securitySchemes: {
        ClerkBearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "Clerk-issued session JWT",
        },
        McpServiceToken: {
          type: "apiKey",
          in: "header",
          name: "X-MCP-Token",
          description: "Controlled service token for the remote MCP server",
        },
        McpActorHeader: {
          type: "apiKey",
          in: "header",
          name: "X-MCP-Actor-User-Id",
          description: "Verified CareCircle user ID or Clerk user ID on whose behalf the MCP tool runs",
        },
      },
      schemas: {
        ApiSuccess: {
          type: "object",
          properties: {
            success: { type: "boolean", enum: [true] },
            data: {},
            meta: { type: "object" },
            requestId: { type: "string" },
          },
          required: ["success", "data"],
        },
        ApiError: {
          type: "object",
          properties: {
            success: { type: "boolean", enum: [false] },
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                details: {},
              },
              required: ["code", "message"],
            },
            requestId: { type: "string" },
          },
          required: ["success", "error"],
        },
        UpdateUserProfile: toSchema(updateUserProfileSchema),
        CreatePerson: toSchema(createPersonSchema),
        UpdatePerson: toSchema(updatePersonSchema),
        CreateContact: toSchema(createContactSchema),
        UpdateContact: toSchema(updateContactSchema),
        CreateMedicine: toSchema(createMedicineSchema),
        UpdateMedicine: toSchema(updateMedicineSchema),
        CreateSchedule: toSchema(createScheduleSchema),
        UpdateSchedule: toSchema(updateScheduleSchema),
        ConfirmDose: toSchema(confirmDoseBodySchema),
        SkipDose: toSchema(skipDoseBodySchema),
        CreateAppointment: toSchema(createAppointmentSchema),
        UpdateAppointment: toSchema(updateAppointmentSchema),
        CreateVitalRecord: toSchema(createVitalRecordSchema),
        CreateRefill: toSchema(createRefillSchema),
        UpdateRefill: toSchema(updateRefillSchema),
        CreateParentAccessToken: toSchema(createParentAccessTokenSchema),
        McpCreateCarePlan: toSchema(mcpCreateCarePlanSchema),
        McpUpdateMedicine: toSchema(mcpUpdateMedicineSchema),
        McpAddAppointment: toSchema(mcpAddAppointmentSchema),
        McpLogVitals: toSchema(mcpLogVitalsSchema),
        McpGetAdherenceReport: toSchema(mcpGetAdherenceReportSchema),
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Health check",
          responses: {
            "200": okResponse("Service is healthy"),
          },
        },
      },
      "/users/me": {
        get: {
          tags: ["Users"],
          summary: "Get current authenticated user",
          security: clerkAuth,
          responses: { "200": okResponse("Current user"), ...errorResponses },
        },
      },
      "/users/me/profile": {
        get: {
          tags: ["Users"],
          summary: "Get current user's profile and notification preferences",
          security: clerkAuth,
          responses: { "200": okResponse("User profile"), ...errorResponses },
        },
        patch: {
          tags: ["Users"],
          summary: "Update current user's profile and notification preferences",
          security: clerkAuth,
          requestBody: jsonBody("UpdateUserProfile", {
            timezone: "America/New_York",
            missedDoseAlertsEnabled: true,
          }),
          responses: { "200": okResponse("Updated profile"), ...errorResponses },
        },
      },
      "/people": {
        post: {
          tags: ["People"],
          summary: "Create a care recipient",
          security: clerkAuth,
          requestBody: jsonBody("CreatePerson", {
            fullName: "Lakshmi Devi",
            preferredName: "Amma",
            relationship: "Mother",
            timezone: "Asia/Kolkata",
            confirmationGraceMinutes: 30,
          }),
          responses: { "201": okResponse("Care recipient created"), ...errorResponses },
        },
        get: {
          tags: ["People"],
          summary: "List accessible care recipients",
          security: clerkAuth,
          responses: { "200": okResponse("List of care recipients"), ...errorResponses },
        },
      },
      "/people/{personId}": {
        get: {
          tags: ["People"],
          summary: "Get care recipient details",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Care recipient details"), ...errorResponses },
        },
        patch: {
          tags: ["People"],
          summary: "Update care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("UpdatePerson"),
          responses: { "200": okResponse("Care recipient updated"), ...errorResponses },
        },
        delete: {
          tags: ["People"],
          summary: "Archive care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Care recipient archived"), ...errorResponses },
        },
      },
      "/people/{personId}/dashboard": {
        get: {
          tags: ["People"],
          summary: "Get dashboard summary for a care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Dashboard data"), ...errorResponses },
        },
      },
      "/people/{personId}/contacts": {
        post: {
          tags: ["Family Contacts"],
          summary: "Add family contact",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("CreateContact", {
            name: "Ravi Kumar",
            relationship: "Son",
            email: "ravi@example.com",
            role: "CAREGIVER",
          }),
          responses: { "201": okResponse("Contact created"), ...errorResponses },
        },
        get: {
          tags: ["Family Contacts"],
          summary: "List family contacts",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Contact list"), ...errorResponses },
        },
      },
      "/contacts/{contactId}": {
        patch: {
          tags: ["Family Contacts"],
          summary: "Update family contact",
          security: clerkAuth,
          parameters: [pathParam("contactId", "Contact ID")],
          requestBody: jsonBody("UpdateContact"),
          responses: { "200": okResponse("Contact updated"), ...errorResponses },
        },
        delete: {
          tags: ["Family Contacts"],
          summary: "Delete family contact",
          security: clerkAuth,
          parameters: [pathParam("contactId", "Contact ID")],
          responses: { "200": okResponse("Contact deleted"), ...errorResponses },
        },
      },
      "/people/{personId}/medicines": {
        post: {
          tags: ["Medicines"],
          summary: "Add medicine for a care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("CreateMedicine", {
            name: "Metformin",
            prescribedDose: "500mg",
            instructions: "Take after breakfast",
            status: "ACTIVE",
          }),
          responses: { "201": okResponse("Medicine created"), ...errorResponses },
        },
        get: {
          tags: ["Medicines"],
          summary: "List medicines for a care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Medicine list"), ...errorResponses },
        },
      },
      "/medicines/{medicineId}": {
        get: {
          tags: ["Medicines"],
          summary: "Get medicine details",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          responses: { "200": okResponse("Medicine details"), ...errorResponses },
        },
        patch: {
          tags: ["Medicines"],
          summary: "Update or verify/discontinue medicine",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          requestBody: jsonBody("UpdateMedicine"),
          responses: { "200": okResponse("Medicine updated"), ...errorResponses },
        },
        delete: {
          tags: ["Medicines"],
          summary: "Cancel medicine (preserves historical dose logs)",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          responses: { "200": okResponse("Medicine cancelled"), ...errorResponses },
        },
      },
      "/medicines/{medicineId}/schedules": {
        post: {
          tags: ["Schedules"],
          summary: "Create schedule and generate dose occurrences",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          requestBody: jsonBody("CreateSchedule", {
            times: ["08:00", "20:00"],
            recurrenceType: "DAILY",
            startDate: "2026-12-13",
            durationDays: 30,
          }),
          responses: { "201": okResponse("Schedule created"), ...errorResponses },
        },
        get: {
          tags: ["Schedules"],
          summary: "List schedules for a medicine",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          responses: { "200": okResponse("Schedules"), ...errorResponses },
        },
      },
      "/schedules/{scheduleId}": {
        patch: {
          tags: ["Schedules"],
          summary: "Update schedule (supersedes future doses while preserving history)",
          security: clerkAuth,
          parameters: [pathParam("scheduleId", "Schedule ID")],
          requestBody: jsonBody("UpdateSchedule"),
          responses: { "200": okResponse("Schedule updated"), ...errorResponses },
        },
        delete: {
          tags: ["Schedules"],
          summary: "Deactivate schedule and cancel future UPCOMING doses",
          security: clerkAuth,
          parameters: [pathParam("scheduleId", "Schedule ID")],
          responses: { "200": okResponse("Schedule deactivated"), ...errorResponses },
        },
      },
      "/people/{personId}/doses/today": {
        get: {
          tags: ["Doses"],
          summary: "Get today's doses in care recipient's timezone",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Today's doses"), ...errorResponses },
        },
      },
      "/people/{personId}/doses": {
        get: {
          tags: ["Doses"],
          summary: "List doses with filters",
          security: clerkAuth,
          parameters: [
            pathParam("personId", "Care recipient ID"),
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "date", in: "query", schema: { type: "string" } },
            { name: "from", in: "query", schema: { type: "string" } },
            { name: "to", in: "query", schema: { type: "string" } },
          ],
          responses: { "200": okResponse("Filtered doses"), ...errorResponses },
        },
      },
      "/people/{personId}/doses/history": {
        get: {
          tags: ["Doses"],
          summary: "Get historical dose log entries",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Dose history"), ...errorResponses },
        },
      },
      "/doses/{doseId}": {
        get: {
          tags: ["Doses"],
          summary: "Get a single dose record",
          security: clerkAuth,
          parameters: [pathParam("doseId", "Dose ID")],
          responses: { "200": okResponse("Dose record"), ...errorResponses },
        },
      },
      "/doses/{doseId}/confirm": {
        post: {
          tags: ["Doses"],
          summary: "Confirm a dose as TAKEN",
          security: clerkAuth,
          parameters: [pathParam("doseId", "Dose ID")],
          requestBody: jsonBody("ConfirmDose"),
          responses: { "200": okResponse("Dose confirmed"), ...errorResponses },
        },
      },
      "/doses/{doseId}/skip": {
        post: {
          tags: ["Doses"],
          summary: "Mark a dose as SKIPPED",
          security: clerkAuth,
          parameters: [pathParam("doseId", "Dose ID")],
          requestBody: jsonBody("SkipDose"),
          responses: { "200": okResponse("Dose skipped"), ...errorResponses },
        },
      },
      "/people/{personId}/appointments": {
        post: {
          tags: ["Appointments"],
          summary: "Create doctor appointment",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("CreateAppointment"),
          responses: { "201": okResponse("Appointment created"), ...errorResponses },
        },
        get: {
          tags: ["Appointments"],
          summary: "List appointments",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Appointments"), ...errorResponses },
        },
      },
      "/appointments/{appointmentId}": {
        patch: {
          tags: ["Appointments"],
          summary: "Update appointment",
          security: clerkAuth,
          parameters: [pathParam("appointmentId", "Appointment ID")],
          requestBody: jsonBody("UpdateAppointment"),
          responses: { "200": okResponse("Appointment updated"), ...errorResponses },
        },
        delete: {
          tags: ["Appointments"],
          summary: "Delete appointment",
          security: clerkAuth,
          parameters: [pathParam("appointmentId", "Appointment ID")],
          responses: { "200": okResponse("Appointment deleted"), ...errorResponses },
        },
      },
      "/people/{personId}/vitals": {
        post: {
          tags: ["Vitals"],
          summary: "Record vital measurement",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("CreateVitalRecord", {
            type: "BLOOD_PRESSURE",
            valueText: "122/78",
            numericValue: 122,
            secondaryValue: 78,
            unit: "mmHg",
          }),
          responses: { "201": okResponse("Vital recorded"), ...errorResponses },
        },
        get: {
          tags: ["Vitals"],
          summary: "List vital measurements",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Vital records"), ...errorResponses },
        },
      },
      "/people/{personId}/reports/adherence": {
        get: {
          tags: ["Reports"],
          summary: "Get adherence report for custom period",
          security: clerkAuth,
          parameters: [
            pathParam("personId", "Care recipient ID"),
            { name: "days", in: "query", schema: { type: "integer", default: 7 } },
          ],
          responses: { "200": okResponse("Adherence report"), ...errorResponses },
        },
      },
      "/people/{personId}/reports/weekly": {
        get: {
          tags: ["Reports"],
          summary: "Get 7-day adherence report",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Weekly adherence report"), ...errorResponses },
        },
      },
      "/people/{personId}/reports/monthly": {
        get: {
          tags: ["Reports"],
          summary: "Get 30-day adherence report",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Monthly adherence report"), ...errorResponses },
        },
      },
      "/people/{personId}/reports/export": {
        get: {
          tags: ["Reports"],
          summary: "Export adherence report as CSV or JSON",
          security: clerkAuth,
          parameters: [
            pathParam("personId", "Care recipient ID"),
            { name: "format", in: "query", schema: { type: "string", enum: ["csv", "json"], default: "csv" } },
          ],
          responses: { "200": { description: "Exported file" }, ...errorResponses },
        },
      },
      "/medicines/{medicineId}/refills": {
        post: {
          tags: ["Refills"],
          summary: "Create refill tracking for a medicine",
          security: clerkAuth,
          parameters: [pathParam("medicineId", "Medicine ID")],
          requestBody: jsonBody("CreateRefill"),
          responses: { "201": okResponse("Refill tracking created"), ...errorResponses },
        },
      },
      "/people/{personId}/refills": {
        get: {
          tags: ["Refills"],
          summary: "List refill tracking records for a care recipient",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          responses: { "200": okResponse("Refill records"), ...errorResponses },
        },
      },
      "/refills/{refillId}": {
        patch: {
          tags: ["Refills"],
          summary: "Update refill tracking quantities or thresholds",
          security: clerkAuth,
          parameters: [pathParam("refillId", "Refill ID")],
          requestBody: jsonBody("UpdateRefill"),
          responses: { "200": okResponse("Refill updated"), ...errorResponses },
        },
      },
      "/people/{personId}/parent-access": {
        post: {
          tags: ["Parent Access"],
          summary: "Generate a scoped, expiring parent confirmation link",
          security: clerkAuth,
          parameters: [pathParam("personId", "Care recipient ID")],
          requestBody: jsonBody("CreateParentAccessToken"),
          responses: { "201": okResponse("Parent access token minted"), ...errorResponses },
        },
      },
      "/parent/{token}": {
        get: {
          tags: ["Parent Access"],
          summary: "Get parent-scoped medicine overview and today's doses",
          parameters: [pathParam("token", "Parent access token")],
          responses: { "200": okResponse("Parent view"), ...errorResponses },
        },
      },
      "/parent/{token}/doses/today": {
        get: {
          tags: ["Parent Access"],
          summary: "Get today's scheduled doses for parent link",
          parameters: [pathParam("token", "Parent access token")],
          responses: { "200": okResponse("Today's doses"), ...errorResponses },
        },
      },
      "/parent/{token}/doses/{doseId}/confirm": {
        post: {
          tags: ["Parent Access"],
          summary: "Parent confirms dose as TAKEN",
          parameters: [
            pathParam("token", "Parent access token"),
            pathParam("doseId", "Dose ID"),
          ],
          requestBody: jsonBody("ConfirmDose"),
          responses: { "200": okResponse("Dose confirmed"), ...errorResponses },
        },
      },
      "/parent/{token}/doses/{doseId}/skip": {
        post: {
          tags: ["Parent Access"],
          summary: "Parent skips dose",
          parameters: [
            pathParam("token", "Parent access token"),
            pathParam("doseId", "Dose ID"),
          ],
          requestBody: jsonBody("SkipDose"),
          responses: { "200": okResponse("Dose skipped"), ...errorResponses },
        },
      },
      "/mcp/tools/create_care_plan": {
        post: {
          tags: ["MCP"],
          summary: "MCP Tool: create_care_plan (creates DRAFT unverified care plan)",
          security: mcpAuth,
          requestBody: jsonBody("McpCreateCarePlan"),
          responses: { "201": okResponse("Draft care plan created"), ...errorResponses },
        },
      },
      "/mcp/tools/update_medicine": {
        post: {
          tags: ["MCP"],
          summary: "MCP Tool: update_medicine",
          security: mcpAuth,
          requestBody: jsonBody("McpUpdateMedicine"),
          responses: { "200": okResponse("Medicine updated"), ...errorResponses },
        },
      },
      "/mcp/tools/add_appointment": {
        post: {
          tags: ["MCP"],
          summary: "MCP Tool: add_appointment",
          security: mcpAuth,
          requestBody: jsonBody("McpAddAppointment"),
          responses: { "201": okResponse("Appointment created"), ...errorResponses },
        },
      },
      "/mcp/tools/log_vitals": {
        post: {
          tags: ["MCP"],
          summary: "MCP Tool: log_vitals",
          security: mcpAuth,
          requestBody: jsonBody("McpLogVitals"),
          responses: { "201": okResponse("Vital logged"), ...errorResponses },
        },
      },
      "/mcp/tools/get_adherence_report": {
        post: {
          tags: ["MCP"],
          summary: "MCP Tool: get_adherence_report",
          security: mcpAuth,
          requestBody: jsonBody("McpGetAdherenceReport"),
          responses: { "200": okResponse("Adherence report"), ...errorResponses },
        },
      },
    },
  };
}

export function registerSwaggerDocs(app: Express): void {
  const spec = buildOpenApiSpec();
  app.get("/api/docs.json", (_req, res) => {
    res.json(spec);
  });
  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      customSiteTitle: "CareCircle API Documentation",
    }),
  );
}

