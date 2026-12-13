import { Router } from "express";
import * as peopleController from "../controllers/people.controller.js";
import { sensitiveRateLimiter } from "../middleware/rate-limit.middleware.js";
import { validate } from "../middleware/validation.middleware.js";
import { personIdParamSchema } from "../schemas/common.schema.js";
import {
  contactIdParamSchema,
  createContactSchema,
  updateContactSchema,
} from "../schemas/contact.schema.js";
import {
  createPersonSchema,
  updatePersonSchema,
} from "../schemas/people.schema.js";

export const peopleRoutes = Router();

peopleRoutes.post(
  "/people",
  validate({ body: createPersonSchema }),
  peopleController.createPerson,
);
peopleRoutes.get("/people", peopleController.listPeople);
peopleRoutes.get(
  "/people/:personId",
  validate({ params: personIdParamSchema }),
  peopleController.getPerson,
);
peopleRoutes.patch(
  "/people/:personId",
  validate({ params: personIdParamSchema, body: updatePersonSchema }),
  peopleController.updatePerson,
);
peopleRoutes.delete(
  "/people/:personId",
  sensitiveRateLimiter,
  validate({ params: personIdParamSchema }),
  peopleController.deletePerson,
);
peopleRoutes.get(
  "/people/:personId/dashboard",
  validate({ params: personIdParamSchema }),
  peopleController.getDashboard,
);

peopleRoutes.post(
  "/people/:personId/contacts",
  validate({ params: personIdParamSchema, body: createContactSchema }),
  peopleController.createContact,
);
peopleRoutes.get(
  "/people/:personId/contacts",
  validate({ params: personIdParamSchema }),
  peopleController.listContacts,
);
peopleRoutes.patch(
  "/contacts/:contactId",
  validate({ params: contactIdParamSchema, body: updateContactSchema }),
  peopleController.updateContact,
);
peopleRoutes.delete(
  "/contacts/:contactId",
  sensitiveRateLimiter,
  validate({ params: contactIdParamSchema }),
  peopleController.deleteContact,
);
