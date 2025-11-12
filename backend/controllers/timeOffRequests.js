import {
  getUserTimeOffRequests,
  getTimeOffRequestById,
  createTimeOffRequest,
  updateTimeOffRequest,
  deleteTimeOffRequest,
  validateDateAvailability,
  getPolicyRulesForUser,
  getOfficeRequestsByStatus,
  getLatestHolidayChangeRequestsByUser,
} from "../models/timeOffRequests.js";
import { getAvailableBalance } from "../models/balances.js";
import {
  updateUserHolidayDate,
  setUserHolidayCustom,
} from "../models/userHolidays.js";
import { getUserById } from "../models/users.js";
import { v4 as uuidv4 } from "uuid";

// Get requests for a user
export const getUserRequests = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ error: "User ID is required" });
    }

    const requests = await getUserTimeOffRequests(userId);
    res.status(200).json(requests);
  } catch (error) {
    console.error("[TimeOff] getUserRequests error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Get request by ID
export const getRequestById = async (req, res) => {
  try {
    const { id } = req.params;

    const request = await getTimeOffRequestById(id);
    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }

    // Get available balance for this user and request type
    const available_days = await getAvailableBalance(
      request.user_id,
      request.time_off_type_id
    );
    const requested_days = request.total_days;
    // Add to response
    request.requested_days = requested_days;
    request.available_days = available_days;

    res.status(200).json(request);
  } catch (error) {
    console.error("[TimeOff] getRequestById error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Get office requests by officeId and status (defaults to open)
export const getOfficeRequests = async (req, res) => {
  try {
    const { officeId } = req.params;
    const { status } = req.query;
    if (!officeId) {
      return res.status(400).json({ error: "Office ID is required" });
    }

    let statuses = null;
    if (status && typeof status === "string") {
      statuses = status
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .map((s) => (s === "accepted" ? "approved" : s))
        .map((s) => (s === "canceled" || s === "cancelled" ? "denied" : s))
        .map((s) => (s === "submitted" ? "requested" : s))
        .filter(Boolean);
      if (statuses.length === 0) statuses = null;
    }

    // Default to open requests if no status provided
    const effectiveStatuses = statuses ?? ["requested", "in_review"];

    const requests = await getOfficeRequestsByStatus(
      officeId,
      effectiveStatuses
    );
    res.status(200).json(requests);
  } catch (error) {
    console.error("[TimeOff] getOfficeRequests error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Get latest holiday change request per user_holiday_id for a user
export const getUserHolidayLatest = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!userId) {
      return res.status(400).json({ error: "User ID is required" });
    }
    const rows = await getLatestHolidayChangeRequestsByUser(userId);
    res.status(200).json(rows);
  } catch (error) {
    console.error("[TimeOff] getUserHolidayLatest error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};
export const createRequest = async (req, res) => {
  try {
    const rawBody = req.body;
    const {
      user_id,
      time_off_type_id,
      start_date,
      end_date: end_date_in,
      reason,
      status = "requested",
      is_holiday_request: is_holiday_request_in = false,
      user_holiday_id = null,
    } = rawBody;
    let client_approval = null;

    // If a file was uploaded, store its public path
    if (req.file) {
      client_approval = `/uploads/${req.file.filename}`;
    } else if (req.body.client_approval) {
      client_approval = req.body.client_approval;
    }

    const isHoliday =
      typeof is_holiday_request_in === "string"
        ? is_holiday_request_in.toLowerCase() === "true"
        : is_holiday_request_in === true;

    // Basic validation: allow holiday requests without time_off_type_id
    const requireType = !isHoliday;
    const hasEnd = Boolean(end_date_in ?? start_date);
    if (
      !user_id ||
      (requireType && !time_off_type_id) ||
      !start_date ||
      !hasEnd
    ) {
      return res.status(400).json({
        error: "User ID, time off type, start date and end date are required",
      });
    }

    // Get user info
    const user = await getUserById(user_id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Validate and normalize dates (avoid timezone issues with 'YYYY-MM-DD')
    const parseYMDToLocalDate = (ymd) => {
      if (!ymd || typeof ymd !== "string") return new Date(NaN);
      const [y, m, d] = ymd.split("-").map(Number);
      return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
    };
    const startDateObj = parseYMDToLocalDate(start_date);
    let endDateObj = parseYMDToLocalDate(
      isHoliday ? start_date : end_date_in || start_date
    );
    if (isNaN(startDateObj) || isNaN(endDateObj)) {
      return res
        .status(400)
        .json({ error: "Invalid start or end date format" });
    }
    // For holiday request, force single day: end = start
    if (isHoliday === true) {
      endDateObj = new Date(startDateObj.getTime());
    }
    // Allow same start and end date (single day)
    if (endDateObj < startDateObj) {
      return res
        .status(400)
        .json({ error: "End date must be the same or after start date" });
    }

    // Validate date availability
    const end_date_effective = isHoliday
      ? start_date
      : end_date_in || start_date;
    const isAvailable = await validateDateAvailability(
      user_id,
      start_date,
      end_date_effective
    );
    if (!isAvailable) {
      return res
        .status(400)
        .json({ error: "You already have a request for overlapping dates" });
    }

    // Calculate total business days (exclude weekends). Ensure local-midnight normalization
    const totalDays = calculateBusinessDays(startDateObj, endDateObj);
    if (isHoliday === true) {
      // Must be exactly 1 business day
      if (totalDays !== 1) {
        return res
          .status(400)
          .json({ error: "Holiday date must be a single weekday" });
      }
    }

    // Create the request
    const requestDateObj = new Date();
    requestDateObj.setHours(0, 0, 0, 0);
    const request_date = requestDateObj.toISOString().split("T")[0];
    const effectiveReason = isHoliday ? null : reason;

    const newRequest = await createTimeOffRequest({
      id: uuidv4(),
      user_id,
      time_off_type_id,
      start_date,
      end_date: isHoliday ? start_date : end_date_in || start_date,
      total_days: totalDays,
      office_id: user.office_id,
      client_approval,
      request_date,
      reason: effectiveReason,
      status, // Pass status to the model
      is_holiday_request: isHoliday,
      user_holiday_id,
    });

    // If it's a holiday change request, mark the user_holiday as custom immediately
    if (isHoliday === true && user_holiday_id) {
      try {
        await setUserHolidayCustom(user_holiday_id, true);
      } catch (e) {
        console.warn("[TimeOff] Failed to mark user_holiday as custom", {
          user_holiday_id,
          error: e?.message,
        });
      }
    }

    // Ensure full URL is generated properly
    const fullServerUrl = `${req.protocol}://${req.get("host")}`;
    if (
      newRequest.client_approval &&
      !newRequest.client_approval.startsWith("http")
    ) {
      newRequest.client_approval = `${fullServerUrl}${newRequest.client_approval}`;
    }

    res.status(201).json({
      message: "Time off request created successfully",
      request: newRequest,
    });
  } catch (error) {
    console.error("[TimeOff] createRequest error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Update request
export const updateRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const existingRequest = await getTimeOffRequestById(id);
    if (!existingRequest) {
      return res.status(404).json({ error: "Request not found" });
    }

    const updatedRequest = await updateTimeOffRequest(id, updateData);

    // If it changes to approved and is a holiday change request, update related user_holiday date
    if (
      updateData.status &&
      updateData.status === "approved" &&
      existingRequest.is_holiday_request === true &&
      existingRequest.user_holiday_id &&
      existingRequest.start_date
    ) {
      try {
        await updateUserHolidayDate(
          existingRequest.user_holiday_id,
          existingRequest.start_date
        );
      } catch (e) {
        console.error("Failed to update user holiday date on approval:", e);
      }
    }
    res.status(200).json({
      message: "Request updated successfully",
      request: updatedRequest,
    });
  } catch (error) {
    console.error("[TimeOff] updateRequest error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Delete request
export const deleteRequest = async (req, res) => {
  try {
    const { id } = req.params;

    const existingRequest = await getTimeOffRequestById(id);
    if (!existingRequest) {
      return res.status(404).json({ error: "Request not found" });
    }

    // Only allow delete when status is pending (requested/in_review)
    const pendingStatuses = new Set(["requested", "in_review"]);
    if (!pendingStatuses.has(existingRequest.status)) {
      return res
        .status(400)
        .json({ error: "Only pending requests can be deleted" });
    }

    await deleteTimeOffRequest(id);
    res.status(200).json({ message: "Request deleted successfully" });
  } catch (error) {
    console.error("[TimeOff] deleteRequest error", error?.message || error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Get policy rules for a user and time off type
export const getPolicyRulesForValidation = async (req, res) => {
  try {
    const { userId, timeOffTypeId } = req.params;

    const rules = await getPolicyRulesForUser(userId, timeOffTypeId);
    res.status(200).json(rules);
  } catch (error) {
    console.error(
      "[TimeOff] getPolicyRulesForValidation error",
      error?.message || error
    );
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// calculate business days
function calculateBusinessDays(startDate, endDate) {
  // count weekdays inclusive
  const start = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate()
  );
  const end = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate()
  );
  let d = start;
  let count = 0;
  while (d <= end) {
    const w = d.getDay();
    if (w !== 0 && w !== 6) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}
