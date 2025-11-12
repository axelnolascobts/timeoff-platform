import pool from "../db.js";

// Get user-specific holidays for a given year
export async function getUserHolidaysByUserId(userId, year = null) {
  if (!userId) throw new Error("userId is required");
  const currentYear = year || new Date().getFullYear();

  const query = `
    SELECT 
      uh.id,
      uh.user_id,
      uh.holiday_id,
      uh.name,
      uh.date,
      uh.year,
      uh.is_birthday,
      uh.is_custom,
      uh.original_date,
      uh.is_recurring,
      uh.status,
      CASE 
        WHEN uh.is_recurring THEN 
          (EXTRACT(YEAR FROM $2::DATE) || '-' || TO_CHAR(COALESCE(h.date, uh.date), 'MM-DD'))::DATE
        ELSE uh.date
      END as display_date
    FROM user_holidays uh
    LEFT JOIN holidays h ON uh.holiday_id = h.id
    WHERE uh.user_id = $1
      AND (uh.year = EXTRACT(YEAR FROM $2::DATE) OR uh.is_recurring = true)
      AND uh.status = true
    ORDER BY display_date ASC
  `;

  const result = await pool.query(query, [userId, currentYear + "-01-01"]);
  return result.rows;
}

// Update a user's holiday date 
export async function updateUserHolidayDate(userHolidayId, newDate) {
  if (!userHolidayId || !newDate) throw new Error("userHolidayId and newDate are required");
  const query = `
    UPDATE user_holidays
    SET 
      original_date = COALESCE(original_date, date),
      date = $2,
      year = EXTRACT(YEAR FROM $2::date)
    WHERE id = $1
    RETURNING *
  `;
  const result = await pool.query(query, [userHolidayId, newDate]);
  return result.rows[0];
}

// Mark a user's holiday as custom 
export async function setUserHolidayCustom(userHolidayId, isCustom = true) {
  if (!userHolidayId) throw new Error("userHolidayId is required");
  const query = `
    UPDATE user_holidays
    SET is_custom = $2
    WHERE id = $1
    RETURNING *
  `;
  const result = await pool.query(query, [userHolidayId, isCustom]);
  return result.rows[0];
}
