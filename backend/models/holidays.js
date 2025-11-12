import pool from "../db.js";
import { v4 as uuidv4 } from "uuid";

//Get all holidays by country ID
export async function getHolidaysByCountryId(countryId, year = null) {
  const currentYear = year || new Date().getFullYear();

  const query = `
    SELECT 
      h.id,
      h.name,
      h.country_id,
      h.date,
      h.is_recurring,
      h.status,
      c.name as country_name,
      CASE 
        WHEN h.is_recurring THEN 
          (EXTRACT(YEAR FROM $2::DATE) || '-' || TO_CHAR(h.date, 'MM-DD'))::DATE
        ELSE h.date
      END as display_date
    FROM holidays h
    JOIN countries c ON h.country_id = c.id
    WHERE h.country_id = $1 AND h.status = true
    ORDER BY h.is_recurring, h.date
  `;

  const result = await pool.query(query, [countryId, currentYear + "-01-01"]);
  return result.rows;
}

//Get holiday by ID
export async function getHolidayById(id) {
  const query = `
    SELECT 
      h.*,
      c.name as country_name
    FROM holidays h
    JOIN countries c ON h.country_id = c.id
    WHERE h.id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

//Create new holiday
export async function createHoliday(holiday) {
  const query = `
    INSERT INTO holidays (
      id, name, country_id, 
      date, is_recurring, status
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *
  `;

  const { name, country_id, date, is_recurring } = holiday;

  const id = uuidv4();

  const result = await pool.query(query, [
    id,
    name,
    country_id,
    date,
    is_recurring ?? true,
    true, // status always true for new holidays
  ]);

  return result.rows[0];
}

//Update holiday
export async function updateHoliday(id, holiday) {
  const query = `
    UPDATE holidays 
    SET name = $2, date = $3, 
        is_recurring = $4
    WHERE id = $1
    RETURNING *
  `;

  const { name, date, is_recurring } = holiday;

  const result = await pool.query(query, [id, name, date, is_recurring]);

  return result.rows[0];
}

//Soft delete holiday (set status to false)
export async function deleteHoliday(id) {
  const query = "UPDATE holidays SET status = false WHERE id = $1 RETURNING *";
  const result = await pool.query(query, [id]);
  return result.rows[0];
}
