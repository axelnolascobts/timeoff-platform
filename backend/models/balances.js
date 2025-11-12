import pool from "../db.js";

// Get balances for a specific user
export async function getUserBalances(userId) {
  if (!userId || typeof userId !== "string") {
    throw new Error("Invalid user ID provided");
  }

  try {
    const result = await pool.query(
      `SELECT 
        b.id,
        b.user_id,
        b.time_off_type_id,
        b.year,
        b.balance,
        b.used,
        COALESCE(b.pending, 0) as pending,
        b.expires_at,
        (b.balance - b.used - COALESCE(b.pending, 0)) as available_days,
        tt.name as time_off_type_name
      FROM balances b
      JOIN time_off_types tt ON b.time_off_type_id = tt.id
      WHERE b.user_id = $1
      ORDER BY tt.name, b.year DESC`,
      [userId]
    );

    return result.rows;
  } catch (err) {
    console.error("Error fetching user balances:", err);
    throw err;
  }
}

// Get available balance for a user and time off type
export async function getAvailableBalance(userId, timeOffTypeId) {
  try {
    const result = await pool.query(
      `SELECT (balance - used - COALESCE(pending, 0)) as available_days
       FROM balances
       WHERE user_id = $1 AND time_off_type_id = $2
       ORDER BY year DESC
       LIMIT 1`,
      [userId, timeOffTypeId]
    );
    return result.rows.length > 0 ? result.rows[0].available_days : null;
  } catch (err) {
    console.error("Error fetching available balance:", err);
    throw err;
  }
}
export async function hasAvailableBalance(userId, timeOffTypeId) {
  if (!userId || !timeOffTypeId) {
    throw new Error("Invalid user ID or time off type ID provided");
  }

  try {
    const result = await pool.query(
      `SELECT 
        (balance - used - COALESCE(pending, 0)) as available_days
      FROM balances 
      WHERE user_id = $1 AND time_off_type_id = $2
      ORDER BY year DESC
      LIMIT 1`,
      [userId, timeOffTypeId]
    );

    return result.rows.length > 0 ? result.rows[0].available_days > 0 : false;
  } catch (err) {
    console.error("Error checking available balance:", err);
    throw err;
  }
}
