import {
  getAllOffices as getAllOfficesModel,
  getOfficeById as getOfficeByIdModel,
  getOfficesByCountry as getOfficesByCountryModel,
  createOffice as createOfficeModel,
  updateOffice as updateOfficeModel,
} from "../models/offices.js";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";

// List offices
export async function getAllOffices(req, res) {
  try {
    const offices = await getAllOfficesModel();
    res.status(200).json(offices);
  } catch (err) {
    console.error("Error fetching all offices:", err);
    res.status(500).json({ error: "Error fetching all offices" });
  }
}

// Get office
export async function getOfficeById(req, res) {
  try {
    const { id } = req.params;
    const officeInfo = await getOfficeByIdModel(id);
    if (!officeInfo) return res.status(404).json({ error: "Office not found" });

    // assemble office object
    const office = {
      id: officeInfo.office_id,
      name: officeInfo.office_name,
      country_id: officeInfo.country_id,
      user: officeInfo.user_id
        ? {
            id: officeInfo.user_id,
            first_name: officeInfo.user_first_name,
            last_name: officeInfo.user_last_name,
            email: officeInfo.user_email,
            start_date: officeInfo.user_start_date
              ? new Date(officeInfo.user_start_date).toISOString().split("T")[0]
              : null,
          }
        : null,
    };

    res.status(200).json(office);
  } catch (err) {
    console.error("Error fetching office by id:", err);
    res.status(500).json({ error: "Error fetching office" });
  }
}

// Offices by country
export async function getOfficesByCountry(req, res) {
  try {
    const { countryId } = req.params;
    const offices = await getOfficesByCountryModel(countryId);
    res.status(200).json(offices);
  } catch (err) {
    console.error("Error fetching offices by country:", err);
    res.status(500).json({ error: "Error fetching offices by country" });
  }
}

// Create office and user
export async function createOffice(req, res) {
  try {
    const { name, country_id, user } = req.body;

    if (
      !name ||
      !country_id ||
      !user?.email ||
      !user?.password ||
      !user?.first_name ||
      !user?.start_date
    ) {
      return res
        .status(400)
        .json({
          error:
            "Name, country, user first_name, email, password and start_date are required",
        });
    }

    // Generate UUID for office
    const id = uuidv4();

    // Hash password before creating user
    const filterPass = await bcrypt.hash(user.password, 10);

    const userInfo = {
      ...user,
      password: filterPass,
    };

    // Pass data to model
    const newOffice = await createOfficeModel({
      id,
      name,
      country_id,
      user: userInfo,
    });

    res.status(201).json(newOffice);
  } catch (err) {
    console.error("Error creating office:", err);
    res.status(500).json({ error: "Error creating office" });
  }
}

// Update office
export async function updateOffice(req, res) {
  try {
    const { id } = req.params;
    const { name, country_id, user } = req.body;

    if (!name || !country_id) {
      return res.status(400).json({ error: "Name and country are required" });
    }

    const updatedOffice = await updateOfficeModel(id, {
      name,
      country_id,
      user,
    });

    if (!updatedOffice) {
      return res.status(404).json({ error: "Office not found" });
    }

    res.status(200).json(updatedOffice);
  } catch (err) {
    console.error("Error updating office:", err);
    res.status(500).json({ error: "Error updating office" });
  }
}
