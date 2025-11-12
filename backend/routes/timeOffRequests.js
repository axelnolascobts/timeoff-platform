import express from "express";
import {
  getUserRequests,
  getRequestById,
  createRequest,
  updateRequest,
  deleteRequest,
  getPolicyRulesForValidation,
  getOfficeRequests,
  getUserHolidayLatest,
} from "../controllers/timeOffRequests.js";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Multer storage configuration for saving images to /public/uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, path.join(__dirname, "../public/uploads"));
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({ storage });
import { authenticateToken } from "../middleware/auth.js";

const router = express.Router();

// All routes require authentication
router.use(authenticateToken);

// Get user requests
router.get("/user/:userId", getUserRequests);

// Get latest holiday-change requests per holiday for a user
router.get("/user/:userId/holiday-latest", getUserHolidayLatest);

// Get office requests by officeId and status (declare BEFORE "/:id" so "/office/..." isn't captured by ":id")
router.get("/office/:officeId", getOfficeRequests);

// Get request by ID
router.get("/:id", getRequestById);

// Create new request with optional client approval file
router.post("/", upload.single("client_approval"), createRequest);

// Update request
router.put("/:id", updateRequest);

// Delete request
router.delete("/:id", deleteRequest);

// Get policy rules for validation
router.get("/policy-rules/:userId/:timeOffTypeId", getPolicyRulesForValidation);

export default router;
