import "dotenv/config";
import crypto from "node:crypto";
import { prisma } from "../src/config/database.js";
import { getLocalDateString, localDateTimeToUtc } from "../src/utils/timezone.js";

function dateDaysAgo(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return getLocalDateString(d, "Asia/Kolkata");
}

function dateDaysFromNow(daysAhead: number): Date {
  return new Date(Date.now() + daysAhead * 86_400_000);
}

async function seedPersonData(owner: { id: string; email: string }) {
  const tz = "Asia/Kolkata";
  const startDate = new Date(`${dateDaysAgo(14)}T00:00:00Z`);

  // 1. Person: Dad (Ramesh Kumar)
  let dad = await prisma.person.findFirst({
    where: { ownerId: owner.id, fullName: "Ramesh Kumar" },
  });
  if (!dad) {
    dad = await prisma.person.create({
      data: {
        ownerId: owner.id,
        fullName: "Ramesh Kumar",
        preferredName: "Dad",
        relationship: "Father",
        dateOfBirth: new Date("1958-04-12T00:00:00Z"),
        timezone: tz,
        confirmationGraceMinutes: 30,
        notes: "Mild hypertension and type 2 diabetes. Prefers morning reminders after breakfast.",
      },
    });
  }

  // Ensure Dad's contacts
  const dadContactsCount = await prisma.familyContact.count({
    where: { personId: dad.id },
  });
  if (dadContactsCount === 0) {
    await prisma.familyContact.createMany({
      data: [
        {
          personId: dad.id,
          name: "Priya Kumar",
          relationship: "Daughter",
          email: "priya.kumar@carecircle.example",
          phone: "+91 98765 43210",
          role: "CAREGIVER",
          isPrimary: true,
          receiveMissedDoseAlerts: true,
          receiveRefillAlerts: true,
          receiveAppointmentAlerts: true,
        },
        {
          personId: dad.id,
          name: "Dr. Anil Sharma",
          relationship: "Cardiologist",
          email: "anil.sharma@clinic.example",
          phone: "+91 98111 22334",
          role: "VIEWER",
          isPrimary: false,
          receiveMissedDoseAlerts: false,
          receiveRefillAlerts: false,
          receiveAppointmentAlerts: true,
        },
      ],
    });
  }

  // Dad's medicines & schedules
  const dadMedsConfig = [
    {
      name: "Amlodipine",
      prescribedDose: "5 mg",
      form: "Tablet",
      instructions: "Take 1 tablet every morning with water after breakfast.",
      times: ["08:00"],
      qty: 4,
      lowStock: 7,
      unit: "tablets",
      refillsLeft: 2,
    },
    {
      name: "Metformin",
      prescribedDose: "500 mg",
      form: "Tablet",
      instructions: "Take with morning and evening meals to avoid stomach upset.",
      times: ["08:30", "20:00"],
      qty: 24,
      lowStock: 10,
      unit: "tablets",
      refillsLeft: 3,
    },
    {
      name: "Atorvastatin",
      prescribedDose: "10 mg",
      form: "Tablet",
      instructions: "Take 1 tablet at bedtime after dinner.",
      times: ["21:00"],
      qty: 18,
      lowStock: 7,
      unit: "tablets",
      refillsLeft: 1,
    },
  ];

  const dadMedicines: Array<{ id: string; scheduleId: string; name: string; dose: string; instructions: string; times: string[] }> = [];

  for (const cfg of dadMedsConfig) {
    let med = await prisma.medicine.findFirst({
      where: { personId: dad.id, name: cfg.name },
      include: { schedules: true },
    });
    if (!med) {
      med = await prisma.medicine.create({
        data: {
          personId: dad.id,
          createdByUserId: owner.id,
          name: cfg.name,
          prescribedDose: cfg.prescribedDose,
          form: cfg.form,
          instructions: cfg.instructions,
          status: "ACTIVE",
          isVerified: true,
          verifiedAt: new Date(),
          verifiedByUserId: owner.id,
          source: "MANUAL",
          schedules: {
            create: {
              times: cfg.times,
              daysOfWeek: [],
              recurrenceType: "DAILY",
              startDate,
              confirmationGraceMinutes: 30,
              isActive: true,
            },
          },
          refillTrackings: {
            create: {
              personId: dad.id,
              quantityRemaining: cfg.qty,
              unit: cfg.unit,
              lowStockThreshold: cfg.lowStock,
              prescriptionRefillsLeft: cfg.refillsLeft,
              lastRefilledAt: dateDaysFromNow(-22),
              nextRefillDueAt: dateDaysFromNow(cfg.qty <= cfg.lowStock ? 4 : 14),
              notes: cfg.qty <= cfg.lowStock ? "Running low — order refill this week." : "Stock is healthy.",
            },
          },
        },
        include: { schedules: true },
      });
    }
    dadMedicines.push({
      id: med.id,
      scheduleId: med.schedules[0].id,
      name: med.name,
      dose: med.prescribedDose,
      instructions: med.instructions ?? "",
      times: cfg.times,
    });
  }

  // Seed 7 days of history + today's doses for Dad
  let sampleUnconfirmedDoseId: string | null = null;
  let sampleUpcomingDoseId: string | null = null;

  for (let daysAgo = 7; daysAgo >= 0; daysAgo--) {
    const localDate = dateDaysAgo(daysAgo);
    for (const med of dadMedicines) {
      for (const localTime of med.times) {
        const scheduledAt = localDateTimeToUtc(localDate, localTime, tz);
        const deadlineAt = new Date(scheduledAt.getTime() + 30 * 60_000);

        let status: "TAKEN" | "SKIPPED" | "MISSED" | "UNCONFIRMED" | "UPCOMING" = "TAKEN";
        let confirmedAt: Date | null = new Date(scheduledAt.getTime() + 10 * 60_000);
        let skippedAt: Date | null = null;
        let missedDetectedAt: Date | null = null;
        let note: string | null = null;

        if (daysAgo === 0) {
          // Today's doses: make morning doses realistic relative to now
          if (localTime === "08:00") {
            status = "TAKEN";
          } else if (localTime === "08:30") {
            status = "UNCONFIRMED";
            confirmedAt = null;
            missedDetectedAt = new Date(deadlineAt.getTime() + 60_000);
            note = "Waiting for confirmation from Dad.";
          } else {
            status = "UPCOMING";
            confirmedAt = null;
          }
        } else if (daysAgo === 2 && med.name === "Atorvastatin") {
          status = "MISSED";
          confirmedAt = null;
          missedDetectedAt = deadlineAt;
          note = "No confirmation received before bedtime.";
        } else if (daysAgo === 4 && med.name === "Metformin" && localTime === "20:00") {
          status = "SKIPPED";
          confirmedAt = null;
          skippedAt = new Date(scheduledAt.getTime() + 15 * 60_000);
          note = "Skipped — light dinner while traveling.";
        }

        const dose = await prisma.doseLog.upsert({
          where: {
            scheduleId_scheduledLocalDate_scheduledLocalTime: {
              scheduleId: med.scheduleId,
              scheduledLocalDate: localDate,
              scheduledLocalTime: localTime,
            },
          },
          update: {},
          create: {
            personId: dad.id,
            medicineId: med.id,
            scheduleId: med.scheduleId,
            medicineNameSnapshot: med.name,
            prescribedDoseSnapshot: med.dose,
            instructionsSnapshot: med.instructions,
            timezoneSnapshot: tz,
            scheduledLocalDate: localDate,
            scheduledLocalTime: localTime,
            scheduledAt,
            confirmationDeadlineAt: deadlineAt,
            status,
            confirmedAt,
            skippedAt,
            missedDetectedAt,
            confirmedByType: confirmedAt || skippedAt ? "PARENT_TOKEN" : null,
            note,
          },
        });

        if (daysAgo === 0 && status === "UNCONFIRMED") sampleUnconfirmedDoseId = dose.id;
        if (daysAgo === 0 && status === "UPCOMING" && !sampleUpcomingDoseId) sampleUpcomingDoseId = dose.id;
      }
    }
  }

  // Dad's appointments
  let dadUpcomingApptId: string | null = null;
  const existingDadAppts = await prisma.appointment.findMany({ where: { personId: dad.id } });
  if (existingDadAppts.length === 0) {
    const appt1 = await prisma.appointment.create({
      data: {
        personId: dad.id,
        createdByUserId: owner.id,
        title: "Cardiology Follow-up",
        doctorName: "Dr. Anil Sharma",
        specialty: "Cardiology",
        location: "Apollo Heart Centre, Room 304",
        scheduledAt: dateDaysFromNow(3),
        timezone: tz,
        notes: "Bring last 2 weeks of blood pressure readings and Amlodipine strip.",
        status: "SCHEDULED",
      },
    });
    dadUpcomingApptId = appt1.id;

    await prisma.appointment.create({
      data: {
        personId: dad.id,
        createdByUserId: owner.id,
        title: "Annual Lipid & HbA1c Panel",
        doctorName: "Dr. Meera Nair",
        specialty: "Pathology",
        location: "Metro Diagnostics Lab",
        scheduledAt: dateDaysFromNow(-10),
        timezone: tz,
        notes: "Fasting blood sample collected. HbA1c improved to 6.8%.",
        status: "COMPLETED",
      },
    });
  } else {
    dadUpcomingApptId = existingDadAppts.find((a) => a.status === "SCHEDULED")?.id ?? null;
  }

  // Dad's vitals
  const dadVitalsCount = await prisma.vitalRecord.count({ where: { personId: dad.id } });
  if (dadVitalsCount === 0) {
    await prisma.vitalRecord.createMany({
      data: [
        {
          personId: dad.id,
          recordedByUserId: owner.id,
          type: "BLOOD_PRESSURE",
          valueText: "126/80",
          numericValue: 126,
          secondaryValue: 80,
          unit: "mmHg",
          recordedAt: dateDaysFromNow(-1),
          timezone: tz,
          notes: "Morning reading before breakfast.",
        },
        {
          personId: dad.id,
          recordedByUserId: owner.id,
          type: "BLOOD_PRESSURE",
          valueText: "130/84",
          numericValue: 130,
          secondaryValue: 84,
          unit: "mmHg",
          recordedAt: dateDaysFromNow(-4),
          timezone: tz,
          notes: "After evening walk.",
        },
        {
          personId: dad.id,
          recordedByUserId: owner.id,
          type: "BLOOD_GLUCOSE",
          valueText: "118",
          numericValue: 118,
          unit: "mg/dL",
          recordedAt: dateDaysFromNow(-1),
          timezone: tz,
          notes: "Fasting blood sugar.",
        },
        {
          personId: dad.id,
          recordedByUserId: owner.id,
          type: "HEART_RATE",
          valueText: "72",
          numericValue: 72,
          unit: "bpm",
          recordedAt: dateDaysFromNow(-1),
          timezone: tz,
        },
        {
          personId: dad.id,
          recordedByUserId: owner.id,
          type: "WEIGHT",
          valueText: "74.5",
          numericValue: 74.5,
          unit: "kg",
          recordedAt: dateDaysFromNow(-3),
          timezone: tz,
        },
      ],
    });
  }

  // 2. Person: Mom (Lakshmi Devi)
  let mom = await prisma.person.findFirst({
    where: { ownerId: owner.id, fullName: "Lakshmi Devi" },
  });
  if (!mom) {
    mom = await prisma.person.create({
      data: {
        ownerId: owner.id,
        fullName: "Lakshmi Devi",
        preferredName: "Mom",
        relationship: "Mother",
        dateOfBirth: new Date("1962-09-21T00:00:00Z"),
        timezone: tz,
        confirmationGraceMinutes: 30,
        notes: "Takes thyroid medication early morning before tea.",
      },
    });
  }

  const momContactsCount = await prisma.familyContact.count({
    where: { personId: mom.id },
  });
  if (momContactsCount === 0) {
    await prisma.familyContact.create({
      data: {
        personId: mom.id,
        name: "Priya Kumar",
        relationship: "Daughter",
        email: "priya.kumar@carecircle.example",
        phone: "+91 98765 43210",
        role: "CAREGIVER",
        isPrimary: true,
        receiveMissedDoseAlerts: true,
        receiveRefillAlerts: true,
        receiveAppointmentAlerts: true,
      },
    });
  }

  const momMedsConfig = [
    {
      name: "Levothyroxine",
      prescribedDose: "50 mcg",
      form: "Tablet",
      instructions: "Take 1 tablet early morning on an empty stomach, 30 min before tea.",
      times: ["07:00"],
      qty: 28,
      lowStock: 7,
      unit: "tablets",
      refillsLeft: 2,
    },
    {
      name: "Vitamin D3",
      prescribedDose: "1000 IU",
      form: "Capsule",
      instructions: "Take 1 capsule after lunch.",
      times: ["13:00"],
      qty: 6,
      lowStock: 7,
      unit: "capsules",
      refillsLeft: 1,
    },
  ];

  const momMedicines: Array<{ id: string; scheduleId: string; name: string; dose: string; instructions: string; times: string[] }> = [];

  for (const cfg of momMedsConfig) {
    let med = await prisma.medicine.findFirst({
      where: { personId: mom.id, name: cfg.name },
      include: { schedules: true },
    });
    if (!med) {
      med = await prisma.medicine.create({
        data: {
          personId: mom.id,
          createdByUserId: owner.id,
          name: cfg.name,
          prescribedDose: cfg.prescribedDose,
          form: cfg.form,
          instructions: cfg.instructions,
          status: "ACTIVE",
          isVerified: true,
          verifiedAt: new Date(),
          verifiedByUserId: owner.id,
          source: "MANUAL",
          schedules: {
            create: {
              times: cfg.times,
              daysOfWeek: [],
              recurrenceType: "DAILY",
              startDate,
              confirmationGraceMinutes: 30,
              isActive: true,
            },
          },
          refillTrackings: {
            create: {
              personId: mom.id,
              quantityRemaining: cfg.qty,
              unit: cfg.unit,
              lowStockThreshold: cfg.lowStock,
              prescriptionRefillsLeft: cfg.refillsLeft,
              lastRefilledAt: dateDaysFromNow(-18),
              nextRefillDueAt: dateDaysFromNow(cfg.qty <= cfg.lowStock ? 6 : 20),
            },
          },
        },
        include: { schedules: true },
      });
    }
    momMedicines.push({
      id: med.id,
      scheduleId: med.schedules[0].id,
      name: med.name,
      dose: med.prescribedDose,
      instructions: med.instructions ?? "",
      times: cfg.times,
    });
  }

  for (let daysAgo = 7; daysAgo >= 0; daysAgo--) {
    const localDate = dateDaysAgo(daysAgo);
    for (const med of momMedicines) {
      for (const localTime of med.times) {
        const scheduledAt = localDateTimeToUtc(localDate, localTime, tz);
        const deadlineAt = new Date(scheduledAt.getTime() + 30 * 60_000);

        let status: "TAKEN" | "SKIPPED" | "MISSED" | "UPCOMING" = "TAKEN";
        let confirmedAt: Date | null = new Date(scheduledAt.getTime() + 8 * 60_000);
        let skippedAt: Date | null = null;
        let missedDetectedAt: Date | null = null;

        if (daysAgo === 0 && localTime === "13:00") {
          status = "UPCOMING";
          confirmedAt = null;
        } else if (daysAgo === 3 && med.name === "Vitamin D3") {
          status = "SKIPPED";
          confirmedAt = null;
          skippedAt = new Date(scheduledAt.getTime() + 20 * 60_000);
        }

        await prisma.doseLog.upsert({
          where: {
            scheduleId_scheduledLocalDate_scheduledLocalTime: {
              scheduleId: med.scheduleId,
              scheduledLocalDate: localDate,
              scheduledLocalTime: localTime,
            },
          },
          update: {},
          create: {
            personId: mom.id,
            medicineId: med.id,
            scheduleId: med.scheduleId,
            medicineNameSnapshot: med.name,
            prescribedDoseSnapshot: med.dose,
            instructionsSnapshot: med.instructions,
            timezoneSnapshot: tz,
            scheduledLocalDate: localDate,
            scheduledLocalTime: localTime,
            scheduledAt,
            confirmationDeadlineAt: deadlineAt,
            status,
            confirmedAt,
            skippedAt,
            missedDetectedAt,
            confirmedByType: confirmedAt || skippedAt ? "PARENT_TOKEN" : null,
          },
        });
      }
    }
  }

  const momApptsCount = await prisma.appointment.count({ where: { personId: mom.id } });
  if (momApptsCount === 0) {
    await prisma.appointment.create({
      data: {
        personId: mom.id,
        createdByUserId: owner.id,
        title: "Endocrinology Review",
        doctorName: "Dr. Kavita Rao",
        specialty: "Endocrinology",
        location: "Fortis Specialty Clinic",
        scheduledAt: dateDaysFromNow(8),
        timezone: tz,
        notes: "Routine TSH check and Vitamin D3 dosage review.",
        status: "SCHEDULED",
      },
    });
  }

  const momVitalsCount = await prisma.vitalRecord.count({ where: { personId: mom.id } });
  if (momVitalsCount === 0) {
    await prisma.vitalRecord.createMany({
      data: [
        {
          personId: mom.id,
          recordedByUserId: owner.id,
          type: "BLOOD_PRESSURE",
          valueText: "118/76",
          numericValue: 118,
          secondaryValue: 76,
          unit: "mmHg",
          recordedAt: dateDaysFromNow(-1),
          timezone: tz,
        },
        {
          personId: mom.id,
          recordedByUserId: owner.id,
          type: "SPO2",
          valueText: "98",
          numericValue: 98,
          unit: "%",
          recordedAt: dateDaysFromNow(-1),
          timezone: tz,
        },
        {
          personId: mom.id,
          recordedByUserId: owner.id,
          type: "HEART_RATE",
          valueText: "68",
          numericValue: 68,
          unit: "bpm",
          recordedAt: dateDaysFromNow(-2),
          timezone: tz,
        },
      ],
    });
  }

  // Notifications
  const notifications = [
    {
      personId: dad.id,
      type: "MISSED_CONFIRMATION_ALERT" as const,
      subject: "Unconfirmed dose for Dad",
      bodySummary: "Dad's Metformin (500 mg) scheduled for 08:30 has not been confirmed yet.",
      status: "PENDING" as const,
      idempotencyKey: `seed-notif-dad-unconfirmed-${owner.id}`,
      doseLogId: sampleUnconfirmedDoseId,
    },
    {
      personId: dad.id,
      type: "REFILL_REMINDER" as const,
      subject: "Low stock alert: Amlodipine 5 mg",
      bodySummary: "Only 4 tablets remaining for Dad (threshold: 7). Consider ordering a refill.",
      status: "PENDING" as const,
      idempotencyKey: `seed-notif-dad-refill-${owner.id}`,
    },
    {
      personId: dad.id,
      type: "APPOINTMENT_REMINDER" as const,
      subject: "Upcoming: Cardiology Follow-up",
      bodySummary: "Dad has an appointment with Dr. Anil Sharma in 3 days at Apollo Heart Centre.",
      status: "SENT" as const,
      idempotencyKey: `seed-notif-dad-appt-${owner.id}`,
      appointmentId: dadUpcomingApptId,
    },
    {
      personId: mom.id,
      type: "UPCOMING_DOSE_REMINDER" as const,
      subject: "Reminder: Vitamin D3 for Mom",
      bodySummary: "Mom's Vitamin D3 (1000 IU) is scheduled for 13:00 after lunch.",
      status: "SENT" as const,
      idempotencyKey: `seed-notif-mom-dose-${owner.id}`,
      doseLogId: sampleUpcomingDoseId,
    },
  ];

  for (const n of notifications) {
    await prisma.notification.upsert({
      where: { idempotencyKey: n.idempotencyKey },
      update: {},
      create: {
        personId: n.personId,
        recipientUserId: owner.id,
        recipientEmail: owner.email,
        type: n.type,
        channel: "EMAIL",
        status: n.status,
        subject: n.subject,
        bodySummary: n.bodySummary,
        idempotencyKey: n.idempotencyKey,
        doseLogId: n.doseLogId ?? null,
        appointmentId: n.appointmentId ?? null,
        sentAt: n.status === "SENT" ? new Date() : null,
      },
    });
  }

  // Seed a stable demo parent access token for Dad so "View Parent Mode" works out of the box.
  const demoParentToken = "carecircle-demo-dad-link";
  const demoTokenHash = crypto.createHash("sha256").update(demoParentToken, "utf8").digest("hex");
  await prisma.parentAccessToken.upsert({
    where: { tokenHash: demoTokenHash },
    update: {
      revokedAt: null,
      expiresAt: dateDaysFromNow(90),
    },
    create: {
      personId: dad.id,
      createdByUserId: owner.id,
      label: "Demo Dad Parent Link",
      tokenHash: demoTokenHash,
      scopes: ["READ_DOSES", "CONFIRM_DOSE", "SKIP_DOSE"],
      expiresAt: dateDaysFromNow(90),
    },
  });

  return { dadId: dad.id, momId: mom.id, demoParentToken };
}

async function main() {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, email: true, firstName: true, lastName: true, clerkUserId: true },
  });

  if (users.length === 0) {
    console.error("No users found in the database. Please sign in to the app first.");
    process.exitCode = 1;
    return;
  }

  console.log(`Found ${users.length} user(s):`);
  for (const u of users) {
    console.log(` - ${u.email} (${u.firstName ?? ""} ${u.lastName ?? ""}) [${u.id}]`);
  }

  const targetUser = users[0];
  console.log(`\nSeeding dummy CareCircle data for: ${targetUser.email} (${targetUser.id})...`);

  const result = await seedPersonData(targetUser);
  console.log("Seed completed successfully!", result);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
