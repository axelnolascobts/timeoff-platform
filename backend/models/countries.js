import pool from "../db.js";

//Get all the countries order by name
export async function getAllCountries() {
  try {
    const result = await pool.query(
      "SELECT id, name, year_type FROM countries ORDER BY name ASC"
    );
    return result.rows;
  } catch (err) {
    console.error("Error fetching countries:", err);
    throw err;
  }
}

//Get a single country by ID
export async function getCountryById(id) {
  try {
    const result = await pool.query(
      "SELECT id, name, year_type FROM countries WHERE id = $1",
      [id]
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error fetching country by ID:", err);
    throw err;
  }
}

//Create a new country
export async function createCountry({ id, name, year_type = "CALENDAR" }) {
  try {
    const result = await pool.query(
      "INSERT INTO countries (id, name, year_type) VALUES ($1, $2, $3) RETURNING *",
      [id, name, year_type]
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error creating country:", err);
    throw err;
  }
}

//Update an existing country
export async function updateCountry(id, { name, year_type }) {
  try {
    const result = await pool.query(
      "UPDATE countries SET name = $1, year_type = $2 WHERE id = $3 RETURNING *",
      [name, year_type, id]
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error updating country:", err);
    throw err;
  }
}
