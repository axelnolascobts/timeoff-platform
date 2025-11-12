import { getUserHolidaysByUserId } from "../models/userHolidays.js";

// List user holidays
export async function getUserHolidays(req, res) {
  try {
    const { userId } = req.params;
    const { year } = req.query;

    if (!userId) return res.status(400).json({ error: "User ID is required" });

    const holidays = await getUserHolidaysByUserId(
      userId,
      year ? parseInt(year, 10) : null
    );
    res.status(200).json(holidays);
  } catch (error) {
    console.error("[UserHolidays] error", error?.message || error);
    res.status(500).json({ error: "Internal server error" });
  }
}
