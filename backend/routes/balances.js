import express from "express";
import {
  getUserTimeoffBalances,
  adjustUserBalances,
  addAdditionalDays,
  updateUserBalances,
} from "../controllers/balances.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

// Get balances for a specific user
router.get("/user/:userId", authenticateToken, getUserTimeoffBalances);

// Adjust balances for a user
router.post("/adjust/:userId", authenticateToken, adjustUserBalances);

// Update balances directly
router.put("/update-balances/:userId", authenticateToken, updateUserBalances);

// Add additional days
router.post("/additional-days", authenticateToken, addAdditionalDays);

export default router;
