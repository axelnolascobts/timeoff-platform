import pool from "../db.js";

// Exclude 'Additional Days' by default from contract-based listings
const ADDITIONAL_DAYS_ID = "66e9f990-28ec-4834-9996-b6f8f0414597";

// Get time off types available for a specific contract type
export async function getTimeOffTypesByContract(contractType) {
  try {
    const result = await pool.query(
      `
      SELECT 
        tot.id,
        tot.name,
        tot.description,
        tot.impacts_balance,
        tot.is_paid,
        ctot.contract_type
      FROM time_off_types tot
      INNER JOIN contract_time_off_types ctot ON tot.id = ctot.time_off_type_id
      WHERE ctot.contract_type = $1
        AND tot.id <> $2
      ORDER BY tot.name ASC
    `,
      [contractType, ADDITIONAL_DAYS_ID]
    );

    return result.rows;
  } catch (err) {
    console.error("Error fetching time off types by contract:", err);
    throw err;
  }
}

// Get a single time off type by id
export async function getTimeOffTypeById(id) {
  try {
    const result = await pool.query(
      `SELECT id, name, description, impacts_balance, is_paid FROM time_off_types WHERE id = $1`,
      [id]
    );
    return result.rows[0];
  } catch (err) {
    console.error("Error fetching time off type by id:", err);
    throw err;
  }
}
