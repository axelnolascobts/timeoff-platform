import { v4 as uuidv4 } from "uuid";
import {
  getAllCountries as getAllCountriesModel,
  getCountryById as getCountryByIdModel,
  createCountry as createCountryModel,
  updateCountry as updateCountryModel,
} from "../models/countries.js";

// List countries
export async function getAllCountries(req, res) {
  try {
    const countries = await getAllCountriesModel();
    res.status(200).json(countries);
  } catch (error) {
    console.error("Error fetching countries:", error);
    res.status(500).json({ error: "Error fetching countries" });
  }
}

// Get country
export async function getCountryById(req, res) {
  const { id } = req.params;
  try {
    const country = await getCountryByIdModel(id);
    if (!country) return res.status(404).json({ error: "Country not found" });
    res.status(200).json(country);
  } catch (error) {
    console.error("Error fetching country:", error);
    res.status(500).json({ error: "Error fetching country" });
  }
}

// Create country
export async function createCountry(req, res) {
  const { name, year_type = "CALENDAR" } = req.body;

  if (!name) return res.status(400).json({ error: "Country name is required" });

  // Validate year_type
  if (year_type && !["CALENDAR", "ANNIVERSARY"].includes(year_type)) {
    return res.status(400).json({
      error: "Year type must be either 'CALENDAR' or 'ANNIVERSARY'",
    });
  }

  try {
    const country = await createCountryModel({
      id: uuidv4(),
      name,
      year_type,
    });
    res.status(201).json(country);
  } catch (error) {
    console.error("Error creating country:", error);
    res.status(500).json({ error: "Error creating country" });
  }
}

// Update country
export async function updateCountry(req, res) {
  const { id } = req.params;
  const { name, year_type } = req.body;

  if (!name) return res.status(400).json({ error: "Country name is required" });

  // Validate year_type if provided
  if (year_type && !["CALENDAR", "ANNIVERSARY"].includes(year_type)) {
    return res.status(400).json({
      error: "Year type must be either 'CALENDAR' or 'ANNIVERSARY'",
    });
  }

  try {
    const newCountry = await updateCountryModel(id, { name, year_type });
    if (!newCountry)
      return res.status(404).json({ error: "Country not found" });
    res.status(200).json(newCountry);
  } catch (error) {
    console.error("Error updating country:", error);
    res.status(500).json({ error: "Error updating country" });
  }
}
