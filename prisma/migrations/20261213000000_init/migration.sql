-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "FamilyRole" AS ENUM ('OWNER', 'CAREGIVER', 'VIEWER');

-- CreateEnum
CREATE TYPE "MedicineStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'DISCONTINUED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ScheduleRecurrence" AS ENUM ('DAILY', 'WEEKDAYS', 'CUSTOM_DAYS');

-- CreateEnum
CREATE TYPE "DoseStatus" AS ENUM ('UPCOMING', 'TAKEN', 'SKIPPED', 'MISSED', 'UNCONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "VitalType" AS ENUM ('BLOOD_PRESSURE', 'BLOOD_GLUCOSE', 'HEART_RATE', 'WEIGHT', 'TEMPERATURE', 'SPO2', 'OTHER');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('UPCOMING_DOSE_REMINDER', 'MISSED_CONFIRMATION_ALERT', 'FAMILY_ALERT', 'REFILL_REMINDER', 'APPOINTMENT_REMINDER');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL', 'IN_APP');

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('USER', 'PARENT_TOKEN', 'MCP_SERVICE', 'SYSTEM');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "phone" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "emailNotificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "missedDoseAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "refillAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "appointmentAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "preferredName" TEXT,
    "relationship" TEXT,
    "dateOfBirth" DATE,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "confirmationGraceMinutes" INTEGER NOT NULL DEFAULT 30,
    "notes" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyMembership" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "FamilyRole" NOT NULL DEFAULT 'CAREGIVER',
    "canManageMedicines" BOOLEAN NOT NULL DEFAULT true,
    "canManageContacts" BOOLEAN NOT NULL DEFAULT false,
    "canReceiveAlerts" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FamilyMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyContact" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "role" "FamilyRole" NOT NULL DEFAULT 'CAREGIVER',
    "receiveMissedDoseAlerts" BOOLEAN NOT NULL DEFAULT true,
    "receiveRefillAlerts" BOOLEAN NOT NULL DEFAULT true,
    "receiveAppointmentAlerts" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FamilyContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Medicine" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "name" TEXT NOT NULL,
    "prescribedDose" TEXT NOT NULL,
    "instructions" TEXT,
    "form" TEXT,
    "status" "MedicineStatus" NOT NULL DEFAULT 'ACTIVE',
    "isVerified" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedByUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "discontinuedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Medicine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicineSchedule" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "times" TEXT[],
    "daysOfWeek" INTEGER[],
    "recurrenceType" "ScheduleRecurrence" NOT NULL DEFAULT 'DAILY',
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "durationDays" INTEGER,
    "confirmationGraceMinutes" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "supersededAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MedicineSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoseLog" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "scheduleId" TEXT,
    "medicineNameSnapshot" TEXT NOT NULL,
    "prescribedDoseSnapshot" TEXT NOT NULL,
    "instructionsSnapshot" TEXT,
    "timezoneSnapshot" TEXT NOT NULL,
    "scheduledLocalDate" TEXT NOT NULL,
    "scheduledLocalTime" TEXT NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "confirmationDeadlineAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "DoseStatus" NOT NULL DEFAULT 'UPCOMING',
    "confirmedAt" TIMESTAMPTZ(3),
    "skippedAt" TIMESTAMPTZ(3),
    "missedDetectedAt" TIMESTAMPTZ(3),
    "confirmedByType" TEXT,
    "confirmedById" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DoseLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "title" TEXT NOT NULL,
    "doctorName" TEXT,
    "specialty" TEXT,
    "location" TEXT,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "notes" TEXT,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "reminderSentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VitalRecord" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "recordedByUserId" TEXT,
    "type" "VitalType" NOT NULL,
    "valueText" TEXT NOT NULL,
    "numericValue" DOUBLE PRECISION,
    "secondaryValue" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VitalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "recipientUserId" TEXT,
    "recipientContactId" TEXT,
    "recipientEmail" TEXT,
    "type" "NotificationType" NOT NULL,
    "channel" "NotificationChannel" NOT NULL DEFAULT 'EMAIL',
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "subject" TEXT NOT NULL,
    "bodySummary" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMPTZ(3),
    "doseLogId" TEXT,
    "appointmentId" TEXT,
    "refillTrackingId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefillTracking" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "quantityRemaining" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'units',
    "lowStockThreshold" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "prescriptionRefillsLeft" INTEGER,
    "lastRefilledAt" TIMESTAMPTZ(3),
    "nextRefillDueAt" TIMESTAMPTZ(3),
    "lowStockAlertSentAt" TIMESTAMPTZ(3),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RefillTracking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParentAccessToken" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "label" TEXT,
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "lastUsedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParentAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "actorType" "AuditActorType" NOT NULL DEFAULT 'USER',
    "actorIdentifier" TEXT,
    "personId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_clerkUserId_key" ON "User"("clerkUserId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_clerkUserId_idx" ON "User"("clerkUserId");

-- CreateIndex
CREATE INDEX "Person_ownerId_idx" ON "Person"("ownerId");

-- CreateIndex
CREATE INDEX "Person_archivedAt_idx" ON "Person"("archivedAt");

-- CreateIndex
CREATE INDEX "FamilyMembership_userId_idx" ON "FamilyMembership"("userId");

-- CreateIndex
CREATE INDEX "FamilyMembership_personId_idx" ON "FamilyMembership"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyMembership_personId_userId_key" ON "FamilyMembership"("personId", "userId");

-- CreateIndex
CREATE INDEX "FamilyContact_personId_idx" ON "FamilyContact"("personId");

-- CreateIndex
CREATE INDEX "FamilyContact_email_idx" ON "FamilyContact"("email");

-- CreateIndex
CREATE INDEX "Medicine_personId_idx" ON "Medicine"("personId");

-- CreateIndex
CREATE INDEX "Medicine_personId_status_idx" ON "Medicine"("personId", "status");

-- CreateIndex
CREATE INDEX "MedicineSchedule_medicineId_idx" ON "MedicineSchedule"("medicineId");

-- CreateIndex
CREATE INDEX "MedicineSchedule_medicineId_isActive_idx" ON "MedicineSchedule"("medicineId", "isActive");

-- CreateIndex
CREATE INDEX "DoseLog_personId_scheduledAt_idx" ON "DoseLog"("personId", "scheduledAt");

-- CreateIndex
CREATE INDEX "DoseLog_personId_status_scheduledAt_idx" ON "DoseLog"("personId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "DoseLog_status_confirmationDeadlineAt_idx" ON "DoseLog"("status", "confirmationDeadlineAt");

-- CreateIndex
CREATE INDEX "DoseLog_medicineId_scheduledAt_idx" ON "DoseLog"("medicineId", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "DoseLog_scheduleId_scheduledLocalDate_scheduledLocalTime_key" ON "DoseLog"("scheduleId", "scheduledLocalDate", "scheduledLocalTime");

-- CreateIndex
CREATE INDEX "Appointment_personId_scheduledAt_idx" ON "Appointment"("personId", "scheduledAt");

-- CreateIndex
CREATE INDEX "Appointment_status_scheduledAt_idx" ON "Appointment"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "VitalRecord_personId_recordedAt_idx" ON "VitalRecord"("personId", "recordedAt");

-- CreateIndex
CREATE INDEX "VitalRecord_personId_type_recordedAt_idx" ON "VitalRecord"("personId", "type", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Notification_personId_createdAt_idx" ON "Notification"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_status_type_idx" ON "Notification"("status", "type");

-- CreateIndex
CREATE INDEX "Notification_doseLogId_idx" ON "Notification"("doseLogId");

-- CreateIndex
CREATE INDEX "RefillTracking_medicineId_idx" ON "RefillTracking"("medicineId");

-- CreateIndex
CREATE INDEX "RefillTracking_personId_quantityRemaining_idx" ON "RefillTracking"("personId", "quantityRemaining");

-- CreateIndex
CREATE UNIQUE INDEX "ParentAccessToken_tokenHash_key" ON "ParentAccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "ParentAccessToken_personId_idx" ON "ParentAccessToken"("personId");

-- CreateIndex
CREATE INDEX "ParentAccessToken_expiresAt_idx" ON "ParentAccessToken"("expiresAt");

-- CreateIndex
CREATE INDEX "AuditLog_personId_createdAt_idx" ON "AuditLog"("personId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyMembership" ADD CONSTRAINT "FamilyMembership_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyMembership" ADD CONSTRAINT "FamilyMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyContact" ADD CONSTRAINT "FamilyContact_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Medicine" ADD CONSTRAINT "Medicine_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicineSchedule" ADD CONSTRAINT "MedicineSchedule_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoseLog" ADD CONSTRAINT "DoseLog_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoseLog" ADD CONSTRAINT "DoseLog_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoseLog" ADD CONSTRAINT "DoseLog_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "MedicineSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VitalRecord" ADD CONSTRAINT "VitalRecord_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientContactId_fkey" FOREIGN KEY ("recipientContactId") REFERENCES "FamilyContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_doseLogId_fkey" FOREIGN KEY ("doseLogId") REFERENCES "DoseLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_refillTrackingId_fkey" FOREIGN KEY ("refillTrackingId") REFERENCES "RefillTracking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefillTracking" ADD CONSTRAINT "RefillTracking_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefillTracking" ADD CONSTRAINT "RefillTracking_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentAccessToken" ADD CONSTRAINT "ParentAccessToken_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParentAccessToken" ADD CONSTRAINT "ParentAccessToken_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

