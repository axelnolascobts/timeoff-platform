import { Router } from "express";
import {
  getAllOffices,
  getOfficeById,
  getOfficesByCountry,
  createOffice,
  updateOffice,
} from "../controllers/offices.js";
import { authenticateToken } from "../middleware/auth.js";

const router = Router();

// Get all offices
router.get("/", authenticateToken, getAllOffices);

// Get office by ID
router.get("/:id", authenticateToken, getOfficeById);

// Get offices by country
router.get("/country/:countryId", authenticateToken, getOfficesByCountry);

// Create new office
router.post("/", authenticateToken, createOffice);

// Update existing office
router.put("/:id", authenticateToken, updateOffice);

export default router;
