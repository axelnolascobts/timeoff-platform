import express from "express";
import {
  getHolidaysByCountryId,
  getHolidayById,
  createHoliday,
  updateHoliday,
  deleteHoliday,
} from "../controllers/holidays.js";
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

//Apply authentication middleware to all routes
router.use(authenticateToken);

//Get holidays by country
router.get("/country/:countryId", getHolidaysByCountryId);

//Get specific holiday by ID
router.get("/:id", getHolidayById);

//Create new holiday (admin only)
router.post("/", createHoliday);

//Update existing holiday (admin only)
router.put("/:id", updateHoliday);

//Delete holiday (admin only)
router.delete("/:id", deleteHoliday);


export default router;
