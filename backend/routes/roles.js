import express from "express";
import { getAllRoles } from "../controllers/roles.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

// Get all roles
router.get("/", authenticateToken, getAllRoles);

export default router;
