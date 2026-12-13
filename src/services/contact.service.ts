import { prisma } from "../config/database.js";
import type {
  CreateContactInput,
  UpdateContactInput,
} from "../schemas/contact.schema.js";
import { recordAuditLog } from "./audit.service.js";
import {
  assertContactAccess,
  assertPersonAccess,
} from "./authorization.service.js";

export async function createContact(
  userId: string,
  personId: string,
  input: CreateContactInput,
) {
  await assertPersonAccess(userId, personId, "MANAGE_CONTACTS");

  return prisma.$transaction(async (tx) => {
    const contact = await tx.familyContact.create({
      data: {
        personId,
        name: input.name,
        relationship: input.relationship ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        role: input.role,
        receiveMissedDoseAlerts: input.receiveMissedDoseAlerts,
        receiveRefillAlerts: input.receiveRefillAlerts,
        receiveAppointmentAlerts: input.receiveAppointmentAlerts,
        isPrimary: input.isPrimary,
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId,
      entityType: "FamilyContact",
      entityId: contact.id,
      action: "FAMILY_CONTACT_CREATED",
      metadata: { role: contact.role, isPrimary: contact.isPrimary },
      tx,
    });

    return contact;
  });
}

export async function listContacts(userId: string, personId: string) {
  await assertPersonAccess(userId, personId, "READ");

  return prisma.familyContact.findMany({
    where: { personId },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
  });
}

export async function updateContact(
  userId: string,
  contactId: string,
  input: UpdateContactInput,
) {
  const { contact } = await assertContactAccess(
    userId,
    contactId,
    "MANAGE_CONTACTS",
  );

  return prisma.$transaction(async (tx) => {
    const updated = await tx.familyContact.update({
      where: { id: contactId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.relationship !== undefined
          ? { relationship: input.relationship }
          : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.receiveMissedDoseAlerts !== undefined
          ? { receiveMissedDoseAlerts: input.receiveMissedDoseAlerts }
          : {}),
        ...(input.receiveRefillAlerts !== undefined
          ? { receiveRefillAlerts: input.receiveRefillAlerts }
          : {}),
        ...(input.receiveAppointmentAlerts !== undefined
          ? { receiveAppointmentAlerts: input.receiveAppointmentAlerts }
          : {}),
        ...(input.isPrimary !== undefined ? { isPrimary: input.isPrimary } : {}),
      },
    });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: contact.personId,
      entityType: "FamilyContact",
      entityId: contactId,
      action: "FAMILY_CONTACT_UPDATED",
      metadata: { updatedFields: Object.keys(input) },
      tx,
    });

    return updated;
  });
}

export async function deleteContact(userId: string, contactId: string) {
  const { contact } = await assertContactAccess(
    userId,
    contactId,
    "MANAGE_CONTACTS",
  );

  return prisma.$transaction(async (tx) => {
    await tx.familyContact.delete({ where: { id: contactId } });

    await recordAuditLog({
      actorUserId: userId,
      actorType: "USER",
      personId: contact.personId,
      entityType: "FamilyContact",
      entityId: contactId,
      action: "FAMILY_CONTACT_DELETED",
      tx,
    });

    return { deleted: true, id: contactId };
  });
}

