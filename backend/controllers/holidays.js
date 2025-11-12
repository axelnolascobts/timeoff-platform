import {
  getHolidaysByCountryId as getHolidaysByCountryIdModel,
  getHolidayById as getHolidayByIdModel,
  createHoliday as createHolidayModel,
  updateHoliday as updateHolidayModel,
  deleteHoliday as deleteHolidayModel,
} from "../models/holidays.js";

// List holidays by country
export async function getHolidaysByCountryId(req, res) {
  const { countryId } = req.params;
  const { year } = req.query;

  try {
    const holidays = await getHolidaysByCountryIdModel(
      countryId,
      year ? parseInt(year) : null
    );
    res.status(200).json(holidays);
  } catch (error) {
    console.error("Error fetching holidays by country:", error);
    res.status(500).json({ error: "Error fetching holidays" });
  }
}

// Get holiday
export async function getHolidayById(req, res) {
  const { id } = req.params;

  try {
    const holiday = await getHolidayByIdModel(id);
    if (!holiday) {
      return res.status(404).json({ error: "Holiday not found" });
    }
    res.status(200).json(holiday);
  } catch (error) {
    console.error("Error fetching holiday:", error);
    res.status(500).json({ error: "Error fetching holiday" });
  }
}

// Create holiday
export async function createHoliday(req, res) {
  const { name, description, country_id, date, is_recurring } = req.body;

  // validate
  if (!name || !country_id || !date) {
    return res
      .status(400)
      .json({ error: "Name, country ID, and date are required" });
  }

  try {
    const holiday = await createHolidayModel({
      name,
      description,
      country_id,
      date,
      is_recurring: is_recurring ?? true,
    });

    res.status(201).json(holiday);
  } catch (error) {
    console.error("Error creating holiday:", error);
    if (error.code === "23505") {
      res.status(409).json({
        error: "A holiday with this configuration already exists",
      });
    } else if (error.code === "23503") {
      res.status(400).json({
        error: "Invalid country ID",
      });
    } else {
      res.status(500).json({ error: "Error creating holiday" });
    }
  }
}

// Update holiday
export async function updateHoliday(req, res) {
  const { id } = req.params;
  const { name, description, date, is_recurring } = req.body;

  if (!name || !date) {
    return res.status(400).json({
      error: "Name and date are required",
    });
  }

  try {
    const holiday = await updateHolidayModel(id, {
      name,
      description,
      date,
      is_recurring,
    });

    if (!holiday) {
      return res.status(404).json({ error: "Holiday not found" });
    }

    res.status(200).json(holiday);
  } catch (error) {
    console.error("Error updating holiday:", error);
    res.status(500).json({ error: "Error updating holiday" });
  }
}

// Delete holiday
export async function deleteHoliday(req, res) {
  const { id } = req.params;

  try {
    const holiday = await deleteHolidayModel(id);
    if (!holiday) {
      return res.status(404).json({ error: "Holiday not found" });
    }
    res.status(200).json({ message: "Holiday deleted successfully" });
  } catch (error) {
    console.error("Error deleting holiday:", error);
    res.status(500).json({ error: "Error deleting holiday" });
  }
}
