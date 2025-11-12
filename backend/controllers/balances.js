import pool from "../db.js";
import { v4 as uuidv4 } from "uuid";
import { getUserById } from "../models/users.js";
import {
  checkPolicyExists,
  createPolicy,
  createPolicyRule,
} from "../models/policies.js";

// Get balances for a user (current year)
export const getUserTimeoffBalances = async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ error: "User ID is required" });
    }

    const currentYear = new Date().getFullYear();

    // balances for the current year with type details
    const query = `
      SELECT 
        b.id,
        b.user_id,
        b.time_off_type_id,
        b.year,
        b.balance,
        b.used,
        COALESCE(b.pending, 0) as pending,
        b.expires_at,
        tot.name as time_off_type_name,
        (
          SELECT MIN(pr.rule_value)
          FROM policies p2
          JOIN policy_rules pr ON pr.policy_id = p2.id
          JOIN rule_types rt ON pr.rule_type_id = rt.id
          JOIN users u2 ON u2.id = b.user_id
          WHERE p2.country_id = u2.country_id 
            AND p2.contract_type = u2.contract_type 
            AND p2.time_off_type_id = b.time_off_type_id 
            AND rt.name = 'Minimum notice days'
        ) as minimum_notice_days
      FROM balances b
      JOIN time_off_types tot ON b.time_off_type_id = tot.id
      WHERE b.user_id = $1 
        AND b.year = $2
      ORDER BY tot.name, b.expires_at NULLS LAST
    `;

    const result = await pool.query(query, [userId, currentYear]);

    // organize
    const balances = result.rows.map((row) => {
      const balance = parseFloat(row.balance) || 0;
      const used = parseFloat(row.used) || 0;
      const pending = parseFloat(row.pending ?? 0) || 0;
      const remaining = balance - used - pending;
      return {
        id: row.id,
        user_id: row.user_id,
        time_off_type_id: row.time_off_type_id,
        time_off_type_name: row.time_off_type_name,
        year: row.year,
        allocated: balance,
        pending,
        used,
        remaining,
        balance,
        expires_at: row.expires_at,
        minimum_notice_days: parseInt(row.minimum_notice_days) || 0,
        available_days: remaining,
      };
    });

    res.status(200).json(balances);
  } catch (error) {
    console.error("Error fetching user timeoff balances:", error);
    res.status(500).json({ error: error.message || "Internal server error" });
  }
};

// Adjust balances for a user
export const adjustUserBalances = async (req, res) => {
  try {
    const { userId } = req.params;
    const { adjustments } = req.body;

    if (!userId || !adjustments || !Array.isArray(adjustments)) {
      return res
        .status(400)
        .json({ error: "User ID and adjustments array are required" });
    }

    const currentYear = new Date().getFullYear();

    for (const adjustment of adjustments) {
      const { time_off_type_id, adjustment: adjustmentValue } = adjustment;

      if (!time_off_type_id || adjustmentValue === undefined) {
        continue;
      }

      // Check existing balance
      const checkQuery = `
        SELECT id, balance FROM balances 
        WHERE user_id = $1 AND time_off_type_id = $2 AND year = $3
      `;
      const checkResult = await pool.query(checkQuery, [
        userId,
        time_off_type_id,
        currentYear,
      ]);

      if (checkResult.rows.length > 0) {
        // Update existing balance
        const currentBalance = parseFloat(checkResult.rows[0].balance) || 0;
        const newBalance = Math.max(
          0,
          currentBalance + parseFloat(adjustmentValue)
        );

        const updateQuery = `
          UPDATE balances 
          SET balance = $1
          WHERE user_id = $2 AND time_off_type_id = $3 AND year = $4
        `;
        await pool.query(updateQuery, [
          newBalance,
          userId,
          time_off_type_id,
          currentYear,
        ]);
      } else {
        // Insert if not exists and adjustment is positive
        if (parseFloat(adjustmentValue) > 0) {
          const insertQuery = `
            INSERT INTO balances (id, user_id, time_off_type_id, year, balance, used)
            VALUES ($1, $2, $3, $4, $5, 0)
          `;
          await pool.query(insertQuery, [
            uuidv4(),
            userId,
            time_off_type_id,
            currentYear,
            parseFloat(adjustmentValue),
          ]);
        }
      }
    }

    res
      .status(200)
      .json({ message: "Balance adjustments applied successfully" });
  } catch (error) {
    console.error("Error adjusting user balances:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Add additional days
export const addAdditionalDays = async (req, res) => {
  try {
    const { user_id, time_off_type_id, days } = req.body;

    if (!user_id || !time_off_type_id || !days) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    const currentYear = new Date().getFullYear();

    const user = await getUserById(user_id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // Ensure a policy exists for this country/contract/type
    const existingPolicy = await checkPolicyExists(
      user.country_id,
      user.contract_type,
      time_off_type_id
    );

    // If not, create policy with "Minimum notice days" rule
    if (!existingPolicy) {
      try {
        // Build policy name from country/contract/type
        const timeOffTypeQuery = `SELECT name FROM time_off_types WHERE id = $1`;
        const timeOffTypeResult = await pool.query(timeOffTypeQuery, [
          time_off_type_id,
        ]);

        if (timeOffTypeResult.rows.length === 0) {
          return res.status(400).json({ error: "Invalid time off type" });
        }

        const timeOffTypeName = timeOffTypeResult.rows[0].name;
        const policyName = `${user.country_name} - ${user.contract_type} - ${timeOffTypeName}`;

        // Create policy (generate id in JS and pass to model)
        const newPolicy = await createPolicy({
          id: uuidv4(),
          time_off_type_id,
          country_id: user.country_id,
          name: policyName,
          contract_type: user.contract_type,
        });

        // Find rule type for "Minimum notice days"
        const ruleTypeQuery = `
          SELECT id FROM rule_types 
          WHERE name = 'Minimum notice days' AND time_off_type_id = $1
        `;
        const ruleTypeResult = await pool.query(ruleTypeQuery, [
          time_off_type_id,
        ]);

        if (ruleTypeResult.rows.length > 0) {
          // Create rule with default value 15 (generate id in JS)
          await createPolicyRule({
            id: uuidv4(),
            policy_id: newPolicy.id,
            rule_type_id: ruleTypeResult.rows[0].id,
            rule_value: 15,
          });
        }
      } catch (policyError) {
        console.error("Error creating policy:", policyError);
      }
    }

    // Find or create additional-days balance
    const checkQuery = `
      SELECT id, balance FROM balances 
      WHERE user_id = $1 AND time_off_type_id = $2 AND year = $3
    `;
    const checkResult = await pool.query(checkQuery, [
      user_id,
      time_off_type_id,
      currentYear,
    ]);

    if (checkResult.rows.length > 0) {
      // Update existing balance
      const currentBalance = parseFloat(checkResult.rows[0].balance) || 0;
      const newBalance = currentBalance + parseFloat(days);

      const updateQuery = `
        UPDATE balances 
        SET balance = $1
        WHERE user_id = $2 AND time_off_type_id = $3 AND year = $4
      `;
      await pool.query(updateQuery, [
        newBalance,
        user_id,
        time_off_type_id,
        currentYear,
      ]);

      res.status(200).json({
        message: "Additional days added to existing balance",
        details: {
          days_added: parseFloat(days),
          total_balance: newBalance,
          action: "updated_existing",
        },
      });
    } else {
      // get expiration
      const countryResult = await pool.query(
        "SELECT year_type FROM countries WHERE id = $1",
        [user.country_id]
      );
      const yearType = countryResult.rows[0]?.year_type || "CALENDAR";

      let expiresAt = null;
      if (yearType === "CALENDAR") {
        // Dec 31 of current year
        expiresAt = new Date(currentYear, 11, 31); // Mes 11 = diciembre
      } else if (yearType === "ANNIVERSARY") {
        // User anniversary date in current year
        const startDate = user.start_date ? new Date(user.start_date) : null;
        if (startDate) {
          expiresAt = new Date(startDate);
          expiresAt.setFullYear(currentYear);
        }
      }

      const insertQuery = `
        INSERT INTO balances (id, user_id, time_off_type_id, year, balance, used, expires_at)
        VALUES ($1, $2, $3, $4, $5, 0, $6)
      `;
      await pool.query(insertQuery, [
        uuidv4(),
        user_id,
        time_off_type_id,
        currentYear,
        parseFloat(days),
        expiresAt ? expiresAt.toISOString().slice(0, 10) : null,
      ]);

      res.status(201).json({
        message: "New additional days balance created",
        details: {
          days_added: parseFloat(days),
          action: "created_new_balance",
          expires_at: expiresAt ? expiresAt.toISOString().slice(0, 10) : null,
        },
      });
    }
  } catch (error) {
    console.error("Error adding additional days:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// NOTE: UUIDs for policies are now generated by the DB when an id is not provided.

// Update balances directly (simple)
export const updateUserBalances = async (req, res) => {
  try {
    const { userId } = req.params;
    const { adjustments } = req.body;

    if (!userId || !adjustments || !Array.isArray(adjustments)) {
      return res
        .status(400)
        .json({ error: "User ID and adjustments array are required" });
    }

    const currentYear = new Date().getFullYear();

    for (const adjustment of adjustments) {
      const { type_name, new_balance, reason } = adjustment;

      if (!type_name || new_balance === undefined) {
        continue;
      }

      // Find time_off_type_id by name
      const typeQuery = `SELECT id FROM time_off_types WHERE name = $1`;
      const typeResult = await pool.query(typeQuery, [type_name]);

      if (typeResult.rows.length === 0) {
        console.warn(`Time off type not found: ${type_name}`);
        continue;
      }

      const time_off_type_id = typeResult.rows[0].id;

      // Check existing balance
      const checkQuery = `
        SELECT id FROM balances 
        WHERE user_id = $1 AND time_off_type_id = $2 AND year = $3
      `;
      const checkResult = await pool.query(checkQuery, [
        userId,
        time_off_type_id,
        currentYear,
      ]);

      if (checkResult.rows.length > 0) {
        // Update existing balance
        const updateQuery = `
          UPDATE balances 
          SET balance = $1
          WHERE user_id = $2 AND time_off_type_id = $3 AND year = $4
        `;
        await pool.query(updateQuery, [
          Math.max(0, parseFloat(new_balance)),
          userId,
          time_off_type_id,
          currentYear,
        ]);
      } else {
        // Insert if not exists and value is positive
        if (parseFloat(new_balance) > 0) {
          const insertQuery = `
            INSERT INTO balances (id, user_id, time_off_type_id, year, balance, used)
            VALUES ($1, $2, $3, $4, $5, 0)
          `;
          await pool.query(insertQuery, [
            uuidv4(),
            userId,
            time_off_type_id,
            currentYear,
            parseFloat(new_balance),
          ]);
        }
      }
    }

    res.status(200).json({ message: "Balances updated successfully" });
  } catch (error) {
    console.error("Error updating user balances:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};
