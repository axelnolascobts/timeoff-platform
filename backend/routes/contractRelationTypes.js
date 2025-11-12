import express from "express";
import {
  getTimeOffTypesForContract,
  getTimeOffTypesForUser,
} from "../controllers/contractRelationTypes.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

// Get time off types for a specific contract type
router.get(
  "/contract/:contractType",
  authenticateToken,
  getTimeOffTypesForContract
);

// Get time off types for a specific user (based on their contract type)
router.get("/user/:userId", authenticateToken, getTimeOffTypesForUser);

export default router;
