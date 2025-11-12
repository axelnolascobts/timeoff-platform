import { Router } from "express";
import {
  getAllCountries,
  getCountryById,
  createCountry,
  updateCountry,
} from "../controllers/countries.js";
import { authenticateToken } from "../middleware/auth.js";

const router = Router();

// Get all countries
router.get("/", authenticateToken, getAllCountries);

// Get country by ID
router.get("/:id", authenticateToken, getCountryById);

// Create new country
router.post("/", authenticateToken, createCountry);

// Update country
router.put("/:id", authenticateToken, updateCountry);

export default router;
