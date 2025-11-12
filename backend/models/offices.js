import pool from "../db.js";
import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcrypt";

//Get all offices with their country information and employee count
export async function getAllOffices() {
  try {
    const result = await pool.query(
      `SELECT 
         o.id, 
         o.name, 
         o.country_id, 
         c.name AS country_name,
         COUNT(u.id) AS employee_count
       FROM offices o 
       JOIN countries c ON o.country_id = c.id 
       LEFT JOIN users u ON u.office_id = o.id AND u.role_id = '4b16aead-2cf2-4311-bee7-1ef97f6ed4b6'
       GROUP BY o.id, o.name, o.country_id, c.name
       ORDER BY o.name`
    );
    return result.rows;
  } catch (err) {
    console.error("Error fetching all offices:", err);
    throw err;
  }
}

//Get office by ID with the user
export async function getOfficeById(id) {
  try {
    const result = await pool.query(
      `SELECT 
         o.id AS office_id,
         o.name AS office_name,
         o.country_id,
         u.id AS user_id,
         u.first_name AS user_first_name,
         u.last_name AS user_last_name,
         u.email AS user_email,
         u.start_date AS user_start_date
       FROM offices o
       LEFT JOIN users u ON u.office_id = o.id AND u.role_id = '841e2d53-3dff-4adb-b28b-a36739b01339'
       WHERE o.id = $1`,
      [id]
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error fetching office by id:", err);
    throw err;
  }
}

//Get offices filtered by country
export async function getOfficesByCountry(countryId) {
  try {
    const result = await pool.query(
      `SELECT 
         o.id, 
         o.name, 
         o.country_id, 
         c.name AS country_name,
         COUNT(u.id) AS employee_count
       FROM offices o 
       JOIN countries c ON o.country_id = c.id 
       LEFT JOIN users u ON u.office_id = o.id AND u.role_id = '4b16aead-2cf2-4311-bee7-1ef97f6ed4b6'
       WHERE o.country_id = $1
       GROUP BY o.id, o.name, o.country_id, c.name
       ORDER BY o.name`,
      [countryId]
    );
    return result.rows;
  } catch (err) {
    console.error("Error fetching offices by country:", err);
    throw err;
  }
}

//Create office with associated office manager user
export async function createOffice({ id, name, country_id, user }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Create office
    const officeResult = await client.query(
      "INSERT INTO offices (id, name, country_id) VALUES ($1, $2, $3) RETURNING *",
      [id, name, country_id]
    );
    const office = officeResult.rows[0];
    // Saved role id for office manager
    const officeManagerRoleId = "841e2d53-3dff-4adb-b28b-a36739b01339";

    // Generate UUID for user if not provided
    const userId = user.id || uuidv4();

    const filterPass = await bcrypt.hash(user.password, 10);

    await client.query(
      `INSERT INTO users 
       (id, first_name, last_name, email, password, role_id, country_id, office_id, start_date, is_temp_password) 
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        userId,
        user.first_name,
        user.last_name || "",
        user.email,
        filterPass,
        officeManagerRoleId,
        country_id,
        office.id,
        user.start_date,
        user.is_temp_password !== undefined ? user.is_temp_password : true, // Use frontend value; if undefined, default to true
      ]
    );
    //if all operations went well, apply it in db
    await client.query("COMMIT");
    return office;
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Error creating office with user:", err);
    throw err;
  } finally {
    client.release();
  }
}

// Update existing office with associated user
export async function updateOffice(id, { name, country_id, user }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Update office
    const officeResult = await client.query(
      "UPDATE offices SET name = $1, country_id = $2 WHERE id = $3 RETURNING *",
      [name, country_id, id]
    );
    const office = officeResult.rows[0];

    if (!office) {
      throw new Error("Office not found");
    }
    // Update associated user if data provided
    if (user) {
      const fields = [];
      const values = [];
      let paramIndex = 1;

      if (user.email) {
        fields.push(`email = $${paramIndex++}`);
        values.push(user.email);
      }
      if (user.start_date) {
        fields.push(`start_date = $${paramIndex++}`);
        values.push(user.start_date);
      }
      if (user.password) {
        const filterPass = await bcrypt.hash(user.password, 10);
        fields.push(`password = $${paramIndex}`);
        values.push(filterPass);
        paramIndex++;
      }

      if (user.first_name) {
        fields.push(`first_name = $${paramIndex++}`);
        values.push(user.first_name);
      }
      if (user.last_name !== undefined) {
        fields.push(`last_name = $${paramIndex++}`);
        values.push(user.last_name);
      }

      if (fields.length > 0) {
        // Update only the office manager user, not all users in the office
        const officeManagerRoleId = "841e2d53-3dff-4adb-b28b-a36739b01339";
        values.push(office.id);
        values.push(officeManagerRoleId);
        await client.query(
          `UPDATE users SET ${fields.join(
            ", "
          )} WHERE office_id = $${paramIndex} AND role_id = $${paramIndex + 1}`,
          values
        );
      }
    }

    await client.query("COMMIT");
    return office;
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Error updating office with user:", err);
    throw err;
  } finally {
    client.release();
  }
}
