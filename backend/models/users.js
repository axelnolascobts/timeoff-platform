import pool from "../db.js";
import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcrypt";

//Find user by ID
export async function getUserById(id) {
  if (!id || typeof id !== "string") {
    throw new Error("Invalid user ID provided");
  }
  try {
    const result = await pool.query(
      `SELECT 
          users.id,
          users.first_name,
          users.last_name,
          users.email,
          users.country_id,
          countries.name AS country_name,
          users.office_id,
          offices.name AS office_name,
          users.start_date,
          users.birth_date,
          users.contract_type,
          users.role_id,
          roles.name AS role_name,
          users.is_temp_password
       FROM users
       JOIN roles ON users.role_id = roles.id
       LEFT JOIN countries ON users.country_id = countries.id
       LEFT JOIN offices ON users.office_id = offices.id
       WHERE users.id = $1`,
      [id]
    );

    return result.rows[0] || null;
  } catch (err) {
    console.error("Error searching user by ID:", err);
    throw err;
  }
}

//Find user by email address

export async function getUserByEmail(email) {
  if (!email || typeof email !== "string") {
    throw new Error("Invalid email provided");
  }
  try {
    const result = await pool.query(
      `SELECT 
          users.*, 
          roles.name AS role_name
       FROM users
       JOIN roles ON users.role_id = roles.id
       WHERE users.email = $1`,
      [email]
    );

    return result.rows[0] || null;
  } catch (err) {
    console.error("Error searching user by email:", err);
    throw err;
  }
}

//Get users with  filters
export async function getUsers({ search, country, office }) {
  try {
    let query = `
      SELECT 
        users.id,
        users.first_name,
        users.last_name,
        users.email,
        users.country_id,
        countries.name AS country_name,
        countries.year_type AS country_year_type,
        users.office_id,
        offices.name AS office_name,
        users.start_date,
        users.birth_date,
        users.contract_type,
        roles.name AS role_name
      FROM users
      JOIN roles ON users.role_id = roles.id
      LEFT JOIN countries ON users.country_id = countries.id
      LEFT JOIN offices ON users.office_id = offices.id
      WHERE users.role_id = $1
    `;

    const params = ["4b16aead-2cf2-4311-bee7-1ef97f6ed4b6"]; // employee role
    let paramIndex = 2;

    if (search) {
      query += ` AND (users.first_name || ' ' || users.last_name) ILIKE $${paramIndex}`;
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (country && country !== "all") {
      query += ` AND users.country_id = $${paramIndex}`;
      params.push(country);
      paramIndex++;
    }

    if (office && office !== "all") {
      query += ` AND users.office_id = $${paramIndex}`;
      params.push(office);
      paramIndex++;
    }

    query += " ORDER BY users.first_name, users.last_name";

    const result = await pool.query(query, params);
    return result.rows;
  } catch (err) {
    console.error("Error fetching users:", err);
    throw err;
  }
}

//Create new user
export async function createUser({
  first_name,
  last_name,
  email,
  password,
  country_id,
  office_id,
  start_date,
  birth_date,
  contract_type = "EMPLOYEE",
}) {
  try {
    const filterPass = await bcrypt.hash(password, 10);
    const id = uuidv4();

    const result = await pool.query(
      `INSERT INTO users 
        (id, first_name, last_name, email, password, country_id, office_id, start_date, birth_date, contract_type)
       VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        id,
        first_name,
        last_name,
        email,
        filterPass,
        country_id,
        office_id,
        start_date,
        birth_date,
        contract_type,
      ]
    );

    return result.rows[0];
  } catch (err) {
    console.error("Error creating user:", err);
    throw err;
  }
}

// Update existing user
export async function updateUser(
  id,
  {
    first_name,
    last_name,
    email,
    password,
    country_id,
    office_id,
    start_date,
    birth_date,
    contract_type,
  }
) {
  try {
    const fields = [];
    const values = [];
    let paramIndex = 1;

    if (first_name) {
      fields.push(`first_name = $${paramIndex}`);
      values.push(first_name);
      paramIndex++;
    }

    if (last_name) {
      fields.push(`last_name = $${paramIndex}`);
      values.push(last_name);
      paramIndex++;
    }

    if (email) {
      fields.push(`email = $${paramIndex}`);
      values.push(email);
      paramIndex++;
    }

    if (password) {
      const filterPass = await bcrypt.hash(password, 10);
      fields.push(`password = $${paramIndex}`);
      values.push(filterPass);
      paramIndex++;
    }

    if (country_id) {
      fields.push(`country_id = $${paramIndex}`);
      values.push(country_id);
      paramIndex++;
    }

    if (office_id) {
      fields.push(`office_id = $${paramIndex}`);
      values.push(office_id);
      paramIndex++;
    }

    if (start_date) {
      fields.push(`start_date = $${paramIndex}`);
      values.push(start_date);
      paramIndex++;
    }

    if (birth_date) {
      fields.push(`birth_date = $${paramIndex}`);
      values.push(birth_date);
      paramIndex++;
    }

    if (contract_type) {
      fields.push(`contract_type = $${paramIndex}`);
      values.push(contract_type);
      paramIndex++;
    }

    if (fields.length === 0) {
      throw new Error("No fields to update");
    }

    // Add user ID at the end
    values.push(id);

    const query = `
      UPDATE users
      SET ${fields.join(", ")}
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0];
  } catch (err) {
    console.error("Error updating user:", err);
    throw err;
  }
}

//Delete user 
export async function deleteUser(id) {
  try {
    const query = `
      DELETE FROM users
      WHERE id = $1
      RETURNING *;
    `;
    const { rows } = await pool.query(query, [id]);
    return rows[0];
  } catch (err) {
    console.error("Error deleting user:", err);
    throw err;
  }
}
