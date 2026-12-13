import { prisma } from "../config/database.js";
import type { FamilyRole, Person } from "../generated/prisma/client.js";
import { ForbiddenError, NotFoundError } from "../utils/errors.js";

export type PersonPermission =
  | "READ"
  | "MANAGE_MEDICINES"
  | "MANAGE_CONTACTS"
  | "OWNER";

export interface PersonAccessResult {
  person: Person;
  role: FamilyRole;
  isOwner: boolean;
}

export async function assertPersonAccess(
  userId: string,
  personId: string,
  permission: PersonPermission = "READ",
): Promise<PersonAccessResult> {
  const person = await prisma.person.findUnique({
    where: { id: personId },
  });

  if (!person || person.archivedAt != null) {
    throw new NotFoundError("Care recipient not found");
  }

  if (person.ownerId === userId) {
    return { person, role: "OWNER", isOwner: true };
  }

  const membership = await prisma.familyMembership.findUnique({
    where: {
      personId_userId: {
        personId,
        userId,
      },
    },
  });

  if (!membership) {
    throw new ForbiddenError("You do not have access to this care recipient");
  }

  if (permission === "OWNER" && membership.role !== "OWNER") {
    throw new ForbiddenError("Owner permission is required for this action");
  }

  if (
    permission === "MANAGE_MEDICINES" &&
    membership.role === "VIEWER"
  ) {
    throw new ForbiddenError("Viewer role cannot modify care plans or logs");
  }

  if (
    permission === "MANAGE_MEDICINES" &&
    membership.role !== "OWNER" &&
    !membership.canManageMedicines
  ) {
    throw new ForbiddenError("You do not have permission to manage medicines or logs");
  }

  if (
    permission === "MANAGE_CONTACTS" &&
    membership.role !== "OWNER" &&
    !membership.canManageContacts
  ) {
    throw new ForbiddenError("You do not have permission to manage family contacts");
  }

  return {
    person,
    role: membership.role,
    isOwner: membership.role === "OWNER",
  };
}

export async function assertMedicineAccess(
  userId: string,
  medicineId: string,
  permission: PersonPermission = "READ",
) {
  const medicine = await prisma.medicine.findUnique({
    where: { id: medicineId },
    include: { person: true },
  });

  if (!medicine || medicine.person.archivedAt !== null) {
    throw new NotFoundError("Medicine not found");
  }

  const access = await assertPersonAccess(userId, medicine.personId, permission);
  return { medicine, access };
}

export async function assertScheduleAccess(
  userId: string,
  scheduleId: string,
  permission: PersonPermission = "READ",
) {
  const schedule = await prisma.medicineSchedule.findUnique({
    where: { id: scheduleId },
    include: {
      medicine: {
        include: { person: true },
      },
    },
  });

  if (!schedule || schedule.medicine.person.archivedAt !== null) {
    throw new NotFoundError("Medicine schedule not found");
  }

  const access = await assertPersonAccess(
    userId,
    schedule.medicine.personId,
    permission,
  );
  return { schedule, access };
}

export async function assertDoseAccess(
  userId: string,
  doseId: string,
  permission: PersonPermission = "READ",
) {
  const dose = await prisma.doseLog.findUnique({
    where: { id: doseId },
    include: { person: true },
  });

  if (!dose || dose.person.archivedAt !== null) {
    throw new NotFoundError("Dose record not found");
  }

  const access = await assertPersonAccess(userId, dose.personId, permission);
  return { dose, access };
}

export async function assertContactAccess(
  userId: string,
  contactId: string,
  permission: PersonPermission = "READ",
) {
  const contact = await prisma.familyContact.findUnique({
    where: { id: contactId },
    include: { person: true },
  });

  if (!contact || contact.person.archivedAt !== null) {
    throw new NotFoundError("Family contact not found");
  }

  const access = await assertPersonAccess(userId, contact.personId, permission);
  return { contact, access };
}

export async function assertAppointmentAccess(
  userId: string,
  appointmentId: string,
  permission: PersonPermission = "READ",
) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { person: true },
  });

  if (!appointment || appointment.person.archivedAt !== null) {
    throw new NotFoundError("Appointment not found");
  }

  const access = await assertPersonAccess(userId, appointment.personId, permission);
  return { appointment, access };
}

export async function assertRefillAccess(
  userId: string,
  refillId: string,
  permission: PersonPermission = "READ",
) {
  const refill = await prisma.refillTracking.findUnique({
    where: { id: refillId },
    include: { person: true, medicine: true },
  });

  if (!refill || refill.person.archivedAt !== null) {
    throw new NotFoundError("Refill tracking record not found");
  }

  const access = await assertPersonAccess(userId, refill.personId, permission);
  return { refill, access };
}
