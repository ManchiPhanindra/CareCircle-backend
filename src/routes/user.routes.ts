import { Router } from "express";
import * as userController from "../controllers/user.controller.js";
import { validate } from "../middleware/validation.middleware.js";
import { updateUserProfileSchema } from "../schemas/user.schema.js";

export const userRoutes = Router();

userRoutes.get("/users/me", userController.getMe);
userRoutes.get("/users/me/profile", userController.getProfile);
userRoutes.get("/users/me/mcp-connection", userController.getMcpConnection);
userRoutes.patch(
  "/users/me/profile",
  validate({ body: updateUserProfileSchema }),
  userController.updateProfile,
);
