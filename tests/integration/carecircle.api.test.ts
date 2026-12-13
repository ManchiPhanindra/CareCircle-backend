import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mockPrisma = await vi.hoisted(async () => {
  const { createInMemoryPrisma } = await import("../helpers/in-memory-prisma.js");
  return createInMemoryPrisma();
});

vi.mock("../../src/config/database.js", () => ({
  prisma: mockPrisma,
  checkDatabaseConnection: async () => true,
  disconnectDatabase: async () => undefined,
}));

vi.mock("../../src/config/clerk.js", () => ({
  clerk: {
    users: {
      getUser: async (clerkUserId: string) => ({
        id: clerkUserId,
        primaryEmailAddressId: "email_1",
        emailAddresses: [
          { id: "email_1", emailAddress: `${clerkUserId}@carecircle.test` },
        ],
        firstName: clerkUserId === "clerk_user_a" ? "Asha" : "Vikram",
        lastName: "Sharma",
      }),
    },
  },
  createClerkExpressMiddleware:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  getAuth: (req: { headers?: Record<string, string | string[] | undefined> }) => {
    const authHeader = req.headers?.["authorization"];
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer test:")) {
      return { userId: authHeader.slice("Bearer test:".length).trim() };
    }
    return { userId: null };
  },
}));

import { createApp } from "../../src/app.js";
import { hashParentToken } from "../../src/middleware/auth.middleware.js";
import {
  processAppointmentReminders,
  processMissedConfirmationAlerts,
  processRefillReminders,
  setCustomEmailSender,
} from "../../src/services/notification.service.js";
import { ensureUpcomingDosesForPerson } from "../../src/services/schedule.service.js";
import { getLocalDateString } from "../../src/utils/timezone.js";

const app = createApp();
const USER_A_AUTH = "Bearer test:clerk_user_a";
const USER_B_AUTH = "Bearer test:clerk_user_b";
const MCP_TOKEN = process.env["MCP_SERVICE_TOKEN"]!;

describe("CareCircle Backend API Integration", () => {
  const sentEmails: Array<{ to: string; subject: string; idempotencyKey: string }> = [];

  beforeAll(() => {
    setCustomEmailSender(async (payload) => {
      sentEmails.push({
        to: payload.to,
        subject: payload.subject,
        idempotencyKey: payload.idempotencyKey,
      });
      return { id: `email_${sentEmails.length}` };
    });
  });

  beforeEach(() => {
    (mockPrisma as unknown as { _reset: () => void })._reset();
    sentEmails.length = 0;
  });

  it("exposes health check and OpenAPI specification", async () => {
    const healthRes = await request(app).get("/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.success).toBe(true);
    expect(healthRes.body.data.status).toBe("ok");

    const specRes = await request(app).get("/api/docs.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe("3.1.0");
    expect(specRes.body.paths["/people"]).toBeDefined();
  });

  it("enforces Clerk authentication and supports user profile preferences", async () => {
    const unauth = await request(app).get("/api/v1/users/me");
    expect(unauth.status).toBe(401);

    const me = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", USER_A_AUTH);
    expect(me.status).toBe(200);
    expect(me.body.data.clerkUserId).toBe("clerk_user_a");

    const updated = await request(app)
      .patch("/api/v1/users/me/profile")
      .set("Authorization", USER_A_AUTH)
      .send({ timezone: "Asia/Kolkata", missedDoseAlertsEnabled: true });
    expect(updated.status).toBe(200);
    expect(updated.body.data.timezone).toBe("Asia/Kolkata");
  });

  it("enforces ownership and authorization across different family users", async () => {
    const createPerson = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({
        fullName: "Lakshmi Devi",
        preferredName: "Amma",
        relationship: "Mother",
        timezone: "Asia/Kolkata",
        confirmationGraceMinutes: 30,
      });
    expect(createPerson.status).toBe(201);
    const personId = createPerson.body.data.id as string;

    // Invalid timezone rejected
    const badTz = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({
        fullName: "Test",
        timezone: "Mars/Olympus",
      });
    expect(badTz.status).toBe(422);

    // User B tries to access User A's care recipient -> 403 Forbidden
    const forbiddenRead = await request(app)
      .get(`/api/v1/people/${personId}`)
      .set("Authorization", USER_B_AUTH);
    expect(forbiddenRead.status).toBe(403);

    const forbiddenMed = await request(app)
      .post(`/api/v1/people/${personId}/medicines`)
      .set("Authorization", USER_B_AUTH)
      .send({ name: "Metformin", prescribedDose: "500mg" });
    expect(forbiddenMed.status).toBe(403);
  });

  it("supports medicine creation, schedule creation, duplicate prevention, dose confirmation/skip, and schedule updates preserving history", async () => {
    const personRes = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({
        fullName: "Ramesh Rao",
        timezone: "UTC",
        confirmationGraceMinutes: 30,
      });
    const personId = personRes.body.data.id as string;

    const medRes = await request(app)
      .post(`/api/v1/people/${personId}/medicines`)
      .set("Authorization", USER_A_AUTH)
      .send({
        name: "Metformin",
        prescribedDose: "500mg",
        instructions: "Take after breakfast and dinner",
        status: "ACTIVE",
      });
    expect(medRes.status).toBe(201);
    expect(medRes.body.data.instructions).toBe("Take after breakfast and dinner");
    const medicineId = medRes.body.data.id as string;

    // Validation failure: CUSTOM_DAYS without daysOfWeek
    const badSched = await request(app)
      .post(`/api/v1/medicines/${medicineId}/schedules`)
      .set("Authorization", USER_A_AUTH)
      .send({
        times: ["08:00"],
        recurrenceType: "CUSTOM_DAYS",
        daysOfWeek: [],
        startDate: "2026-12-13",
      });
    expect(badSched.status).toBe(422);

    const todayUtc = getLocalDateString(new Date(), "UTC");
    const schedRes = await request(app)
      .post(`/api/v1/medicines/${medicineId}/schedules`)
      .set("Authorization", USER_A_AUTH)
      .send({
        times: ["08:00", "20:00"],
        recurrenceType: "DAILY",
        startDate: todayUtc,
        durationDays: 5,
      });
    expect(schedRes.status).toBe(201);
    expect(schedRes.body.data.generatedDoses).toBe(10);
    const scheduleId = schedRes.body.data.schedule.id as string;

    // Re-running dose generator must not duplicate doses
    const dupRun = await ensureUpcomingDosesForPerson(personId, 14);
    expect(dupRun).toBe(0);

    // Fetch today's doses and confirm first, skip second
    const todayRes = await request(app)
      .get(`/api/v1/people/${personId}/doses/today`)
      .set("Authorization", USER_A_AUTH);
    expect(todayRes.status).toBe(200);
    expect(todayRes.body.data.doses).toHaveLength(2);

    const firstDoseId = todayRes.body.data.doses[0].id as string;
    const secondDoseId = todayRes.body.data.doses[1].id as string;

    const confirmRes = await request(app)
      .post(`/api/v1/doses/${firstDoseId}/confirm`)
      .set("Authorization", USER_A_AUTH)
      .send({ note: "Taken with breakfast" });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe("TAKEN");

    // Cannot skip an already TAKEN dose
    const invalidSkip = await request(app)
      .post(`/api/v1/doses/${firstDoseId}/skip`)
      .set("Authorization", USER_A_AUTH)
      .send({});
    expect(invalidSkip.status).toBe(409);

    const skipRes = await request(app)
      .post(`/api/v1/doses/${secondDoseId}/skip`)
      .set("Authorization", USER_A_AUTH)
      .send({ note: "Fasting lab test" });
    expect(skipRes.status).toBe(200);
    expect(skipRes.body.data.status).toBe("SKIPPED");

    // Update schedule: must supersede old schedule while keeping TAKEN/SKIPPED history intact
    const updateSched = await request(app)
      .patch(`/api/v1/schedules/${scheduleId}`)
      .set("Authorization", USER_A_AUTH)
      .send({ times: ["09:00"] });
    expect(updateSched.status).toBe(200);
    expect(updateSched.body.data.supersededScheduleId).toBe(scheduleId);

    const confirmedDoseAfterUpdate = await request(app)
      .get(`/api/v1/doses/${firstDoseId}`)
      .set("Authorization", USER_A_AUTH);
    expect(confirmedDoseAfterUpdate.status).toBe(200);
    expect(confirmedDoseAfterUpdate.body.data.status).toBe("TAKEN");
  });

  it("detects unconfirmed doses past confirmation deadline and sends idempotent family alerts", async () => {
    const personRes = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({
        fullName: "Meena Kumari",
        timezone: "UTC",
        confirmationGraceMinutes: 30,
      });
    const personId = personRes.body.data.id as string;

    await request(app)
      .post(`/api/v1/people/${personId}/contacts`)
      .set("Authorization", USER_A_AUTH)
      .send({
        name: "Son Contact",
        email: "son@carecircle.test",
        receiveMissedDoseAlerts: true,
      });

    const medRes = await request(app)
      .post(`/api/v1/people/${personId}/medicines`)
      .set("Authorization", USER_A_AUTH)
      .send({ name: "Amlodipine", prescribedDose: "5mg", status: "ACTIVE" });
    const medicineId = medRes.body.data.id as string;

    const todayUtc = getLocalDateString(new Date(), "UTC");
    await request(app)
      .post(`/api/v1/medicines/${medicineId}/schedules`)
      .set("Authorization", USER_A_AUTH)
      .send({
        times: ["00:05"],
        recurrenceType: "DAILY",
        startDate: todayUtc,
        endDate: todayUtc,
      });

    // Advance clock well past today's confirmation deadline
    const futureCheck = new Date(Date.now() + 24 * 3600_000);
    const firstRun = await processMissedConfirmationAlerts(futureCheck);
    expect(firstRun.newlyUnconfirmedCount).toBe(1);
    expect(firstRun.alertsSent).toBe(2); // Owner user + 1 family contact
    expect(sentEmails).toHaveLength(2);
    // Must not give medical advice
    expect(sentEmails[0]?.subject).not.toMatch(/diagnos|prescri|medical advice/i);

    // Second run must be idempotent (no duplicate alerts or emails)
    const secondRun = await processMissedConfirmationAlerts(futureCheck);
    expect(secondRun.newlyUnconfirmedCount).toBe(0);
    expect(secondRun.alertsSent).toBe(0);
    expect(sentEmails).toHaveLength(2);
  });

  it("enforces parent access token hashing, scoping, expiration, and revocation", async () => {
    const personA = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({ fullName: "Parent A", timezone: "UTC" });
    const personAId = personA.body.data.id as string;

    const personB = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_B_AUTH)
      .send({ fullName: "Parent B", timezone: "UTC" });
    const personBId = personB.body.data.id as string;

    await request(app)
      .post(`/api/v1/people/${personAId}/contacts`)
      .set("Authorization", USER_A_AUTH)
      .send({ name: "Secret Contact", email: "private@example.com" });

    const todayUtc = getLocalDateString(new Date(), "UTC");
    const medA = await request(app)
      .post(`/api/v1/people/${personAId}/medicines`)
      .set("Authorization", USER_A_AUTH)
      .send({ name: "Aspirin", prescribedDose: "75mg", status: "ACTIVE" });
    await request(app)
      .post(`/api/v1/medicines/${medA.body.data.id}/schedules`)
      .set("Authorization", USER_A_AUTH)
      .send({ times: ["08:00"], recurrenceType: "DAILY", startDate: todayUtc, durationDays: 1 });

    const medB = await request(app)
      .post(`/api/v1/people/${personBId}/medicines`)
      .set("Authorization", USER_B_AUTH)
      .send({ name: "OtherMed", prescribedDose: "10mg", status: "ACTIVE" });
    await request(app)
      .post(`/api/v1/medicines/${medB.body.data.id}/schedules`)
      .set("Authorization", USER_B_AUTH)
      .send({ times: ["08:00"], recurrenceType: "DAILY", startDate: todayUtc, durationDays: 1 });

    const dosesB = await request(app)
      .get(`/api/v1/people/${personBId}/doses/today`)
      .set("Authorization", USER_B_AUTH);
    const otherFamilyDoseId = dosesB.body.data.doses[0].id as string;

    // Mint parent token for Person A
    const tokenRes = await request(app)
      .post(`/api/v1/people/${personAId}/parent-access`)
      .set("Authorization", USER_A_AUTH)
      .send({ label: "Amma phone", expiresInHours: 48, scopes: ["READ_DOSES", "CONFIRM_DOSE"] });
    expect(tokenRes.status).toBe(201);
    const rawToken = tokenRes.body.data.token as string;
    const tokenId = tokenRes.body.data.tokenId as string;

    // Verify stored token in DB is hashed, not plaintext
    const storedTokens = (mockPrisma as unknown as { _tables: Record<string, Array<Record<string, unknown>>> })._tables["parentAccessToken"]!;
    expect(storedTokens[0]?.["tokenHash"]).toBe(hashParentToken(rawToken));
    expect(storedTokens[0]?.["tokenHash"]).not.toBe(rawToken);

    // Parent overview works without Clerk account and does not expose contacts
    const parentOverview = await request(app).get(`/api/v1/parent/${rawToken}`);
    expect(parentOverview.status).toBe(200);
    expect(parentOverview.body.data.contacts).toBeUndefined();
    expect(parentOverview.body.data.today.doses).toHaveLength(1);
    const doseAId = parentOverview.body.data.today.doses[0].id as string;

    // Cross-family dose confirmation rejected with 404
    const crossFamily = await request(app)
      .post(`/api/v1/parent/${rawToken}/doses/${otherFamilyDoseId}/confirm`)
      .send({});
    expect(crossFamily.status).toBe(404);

    // Missing SKIP_DOSE scope rejected with 403
    const forbiddenSkip = await request(app)
      .post(`/api/v1/parent/${rawToken}/doses/${doseAId}/skip`)
      .send({});
    expect(forbiddenSkip.status).toBe(403);

    // Confirm allowed
    const confirmParent = await request(app)
      .post(`/api/v1/parent/${rawToken}/doses/${doseAId}/confirm`)
      .send({});
    expect(confirmParent.status).toBe(200);
    expect(confirmParent.body.data.status).toBe("TAKEN");

    // Expired token rejected with 401
    storedTokens[0]!["expiresAt"] = new Date(Date.now() - 60_000);
    const expiredRes = await request(app).get(`/api/v1/parent/${rawToken}/doses/today`);
    expect(expiredRes.status).toBe(401);

    // Restore expiry and revoke -> rejected with 401
    storedTokens[0]!["expiresAt"] = new Date(Date.now() + 60_000);
    await request(app)
      .delete(`/api/v1/people/${personAId}/parent-access/${tokenId}`)
      .set("Authorization", USER_A_AUTH);
    const revokedRes = await request(app).get(`/api/v1/parent/${rawToken}`);
    expect(revokedRes.status).toBe(401);
  });

  it("validates MCP tools, creates DRAFT care plans pending human review, and supports appointments/vitals/reports", async () => {
    const personRes = await request(app)
      .post("/api/v1/people")
      .set("Authorization", USER_A_AUTH)
      .send({ fullName: "Sita Devi", timezone: "Asia/Kolkata" });
    const personId = personRes.body.data.id as string;

    // Missing MCP credentials -> 401
    const unauthMcp = await request(app)
      .post("/api/v1/mcp/tools/create_care_plan")
      .send({ person: personId, medicines: [] });
    expect(unauthMcp.status).toBe(401);

    // Invalid MCP payload (empty medicines) -> 422
    const invalidMcp = await request(app)
      .post("/api/v1/mcp/tools/create_care_plan")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({ person: personId, medicines: [], family_contacts: [] });
    expect(invalidMcp.status).toBe(422);

    // Valid MCP create_care_plan -> creates DRAFT unverified care plan, no active doses yet
    const mcpPlan = await request(app)
      .post("/api/v1/mcp/tools/create_care_plan")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({
        person: personId,
        medicines: [
          {
            name: "Atorvastatin",
            dose: "10mg",
            times: ["21:00"],
            days: ["Monday", "Wednesday", "Friday"],
            notes: "Take at bedtime",
          },
        ],
        family_contacts: [],
      });
    expect(mcpPlan.status).toBe(201);
    expect(mcpPlan.body.data.status).toBe("DRAFT_PENDING_HUMAN_REVIEW");
    expect(mcpPlan.body.data.requiresHumanConfirmation).toBe(true);
    expect(mcpPlan.body.data.medicines[0].status).toBe("DRAFT");
    expect(mcpPlan.body.data.medicines[0].isVerified).toBe(false);
    const draftMedId = mcpPlan.body.data.medicines[0].id as string;

    // No doses generated while DRAFT
    const dosesBeforeVerify = await request(app)
      .get(`/api/v1/people/${personId}/doses`)
      .set("Authorization", USER_A_AUTH);
    expect(dosesBeforeVerify.body.data.total).toBe(0);

    // Human reviews and activates medicine -> schedules activate
    const verifyRes = await request(app)
      .patch(`/api/v1/medicines/${draftMedId}`)
      .set("Authorization", USER_A_AUTH)
      .send({ status: "ACTIVE", isVerified: true });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe("ACTIVE");

    // MCP add_appointment, log_vitals, update_medicine, get_adherence_report
    const apptRes = await request(app)
      .post("/api/v1/mcp/tools/add_appointment")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({
        person: personId,
        title: "Cardiology Follow-up",
        doctorName: "Dr. Nair",
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
    expect(apptRes.status).toBe(201);

    const vitalsRes = await request(app)
      .post("/api/v1/mcp/tools/log_vitals")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({
        person: personId,
        type: "BLOOD_PRESSURE",
        valueText: "120/80",
        numericValue: 120,
        secondaryValue: 80,
        unit: "mmHg",
      });
    expect(vitalsRes.status).toBe(201);

    const updateMedRes = await request(app)
      .post("/api/v1/mcp/tools/update_medicine")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({
        medicineId: draftMedId,
        notes: "Take with water at 21:00",
      });
    expect(updateMedRes.status).toBe(200);

    const reportRes = await request(app)
      .post("/api/v1/mcp/tools/get_adherence_report")
      .set("X-MCP-Token", MCP_TOKEN)
      .set("X-MCP-Actor-User-Id", "clerk_user_a")
      .send({ person: personId, period: "weekly" });
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.summary).toBeDefined();

    // Refills, Dashboard, and CSV Export
    const refillRes = await request(app)
      .post(`/api/v1/medicines/${draftMedId}/refills`)
      .set("Authorization", USER_A_AUTH)
      .send({ quantityRemaining: 3, unit: "tablets", lowStockThreshold: 5 });
    expect(refillRes.status).toBe(201);

    const dashRes = await request(app)
      .get(`/api/v1/people/${personId}/dashboard`)
      .set("Authorization", USER_A_AUTH);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.lowStockAlerts).toHaveLength(1);
    expect(dashRes.body.data.upcomingAppointments).toHaveLength(1);

    const exportRes = await request(app)
      .get(`/api/v1/people/${personId}/reports/export?format=csv`)
      .set("Authorization", USER_A_AUTH);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers["content-type"]).toContain("text/csv");

    // Refill & appointment reminder jobs run idempotently
    const refillAlerts = await processRefillReminders();
    expect(refillAlerts.lowStockCount).toBe(1);
    expect(refillAlerts.alertsSent).toBe(1);
    const refillAlertsRepeat = await processRefillReminders();
    expect(refillAlertsRepeat.alertsSent).toBe(0);

    const apptAlerts = await processAppointmentReminders(48);
    expect(apptAlerts.appointmentsChecked).toBe(1);
    expect(apptAlerts.alertsSent).toBe(1);
    const apptAlertsRepeat = await processAppointmentReminders(48);
    expect(apptAlertsRepeat.alertsSent).toBe(0);

    // User notification opt-out prevents email delivery while recording SKIPPED status
    await request(app)
      .patch("/api/v1/users/me/profile")
      .set("Authorization", USER_A_AUTH)
      .send({ emailNotificationsEnabled: false });

    const newMed = await request(app)
      .post(`/api/v1/people/${personId}/medicines`)
      .set("Authorization", USER_A_AUTH)
      .send({ name: "Vitamin D3", prescribedDose: "1000 IU", status: "ACTIVE" });
    await request(app)
      .post(`/api/v1/medicines/${newMed.body.data.id}/refills`)
      .set("Authorization", USER_A_AUTH)
      .send({ quantityRemaining: 1, unit: "capsules", lowStockThreshold: 5 });

    const beforeOptOutCount = sentEmails.length;
    await processRefillReminders();
    expect(sentEmails.length).toBe(beforeOptOutCount);
  });
});
