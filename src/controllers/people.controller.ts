import type { Request, Response } from "express";
import type {
  CreateContactInput,
  UpdateContactInput,
} from "../schemas/contact.schema.js";
import type {
  CreatePersonInput,
  UpdatePersonInput,
} from "../schemas/people.schema.js";
import * as contactService from "../services/contact.service.js";
import * as peopleService from "../services/people.service.js";
import * as reportService from "../services/report.service.js";
import {
  getAuthUserId,
  getValidatedBody,
  getValidatedParams,
} from "../utils/request.js";
import { sendSuccess } from "../utils/response.js";

export async function createPerson(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const body = getValidatedBody<CreatePersonInput>(req);
  const data = await peopleService.createPerson(userId, body);
  sendSuccess(res, data, 201);
}

export async function listPeople(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const data = await peopleService.listPeople(userId);
  sendSuccess(res, data);
}

export async function getPerson(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await peopleService.getPersonById(userId, personId);
  sendSuccess(res, data);
}

export async function updatePerson(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<UpdatePersonInput>(req);
  const data = await peopleService.updatePerson(userId, personId, body);
  sendSuccess(res, data);
}

export async function deletePerson(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await peopleService.archivePerson(userId, personId);
  sendSuccess(res, data);
}

export async function getDashboard(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await reportService.getPersonDashboard(userId, personId);
  sendSuccess(res, data);
}

export async function createContact(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const body = getValidatedBody<CreateContactInput>(req);
  const data = await contactService.createContact(userId, personId, body);
  sendSuccess(res, data, 201);
}

export async function listContacts(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { personId } = getValidatedParams<{ personId: string }>(req);
  const data = await contactService.listContacts(userId, personId);
  sendSuccess(res, data);
}

export async function updateContact(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { contactId } = getValidatedParams<{ contactId: string }>(req);
  const body = getValidatedBody<UpdateContactInput>(req);
  const data = await contactService.updateContact(userId, contactId, body);
  sendSuccess(res, data);
}

export async function deleteContact(req: Request, res: Response): Promise<void> {
  const userId = getAuthUserId(req);
  const { contactId } = getValidatedParams<{ contactId: string }>(req);
  const data = await contactService.deleteContact(userId, contactId);
  sendSuccess(res, data);
}

