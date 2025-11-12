import express from "express";
import { getUserHolidays } from "../controllers/userHolidays.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

router.use(authenticateToken);

// GET /user-holidays/user/:userId?year=YYYY
router.get("/user/:userId", getUserHolidays);

export default router;
