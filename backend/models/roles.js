import pool from "../db.js";

// Get all roles from database
export async function getAllRoles() {
  try {
    const result = await pool.query(
      `SELECT id, name, description
       FROM roles
       ORDER BY name`
    );
    return result.rows;
  } catch (err) {
    console.error("Error fetching roles:", err);
    throw err;
  }
}
