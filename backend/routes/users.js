import express from "express";
import {
  loginUser,
  getUserByIdController,
  getUsersFiltered,
  createNewUser,
  editUser,
  deleteUserController,
  changeTempPassword,
} from "../controllers/users.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

// User authentication
router.post("/login", loginUser);

// Get users with filters
router.get("/", authenticateToken, getUsersFiltered);

// Get single user by ID
router.get("/:userId", authenticateToken, getUserByIdController);

// Create new user
router.post("/", authenticateToken, createNewUser);

// Update user
router.put("/:id", authenticateToken, editUser);

// Change temporary password
router.post("/change-temp-password", authenticateToken, changeTempPassword);

// Delete user
router.delete("/:id", authenticateToken, deleteUserController);

export default router;
