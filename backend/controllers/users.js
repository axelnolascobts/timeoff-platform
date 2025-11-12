import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import pool from "../db.js";
import {
  getUserByEmail,
  getUserById,
  getUsers,
  createUser,
  updateUser,
  deleteUser,
} from "../models/users.js";
import dotenv from "dotenv";

dotenv.config();

// Login
export async function loginUser(req, res) {
  const { email, password } = req.body;

  // Validate required parameters
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  try {
    const user = await getUserByEmail(email);
    if (!user)
      return res
        .status(404)
        .json({ error: "Email not found. Please check your credentials." });

    // Compare passwords
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid)
      return res
        .status(401)
        .json({ error: "Incorrect password. Please try again." });

    // Generate JWT token for session
    const token = jwt.sign(
      { id: user.id, email: user.email, role_id: user.role_id, role_name: user.role_name },
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );

    // success
    res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role_name: user.role_name,
        office_id: user.office_id,
        country_id: user.country_id,
        is_temp_password: user.is_temp_password,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unexpected error" });
  }
}

// Get user by ID
export async function getUserByIdController(req, res) {
  try {
    const { userId } = req.params;
    if (!userId) {
      return res.status(400).json({ error: "User ID is required" });
    }

    const user = await getUserById(userId);

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    res.status(200).json(user);
  } catch (err) {
    console.error("Error fetching user by ID:", err);
    res.status(500).json({ error: "Error fetching user" });
  }
}

// List users (filtered)
export async function getUsersFiltered(req, res) {
  try {
    const { search, country, office } = req.query;
    const users = await getUsers({ search, country, office });
    res.status(200).json(users);
  } catch (err) {
    console.error("Error fetching users:", err);
    res.status(500).json({ error: "Error fetching users" });
  }
}

// Create user
export async function createNewUser(req, res) {
  try {
    const {
      first_name,
      last_name,
      email,
      password,
      country_id,
      office_id,
      start_date,
      birth_date,
      contract_type = "EMPLOYEE",
    } = req.body;

    if (
      !first_name ||
      !last_name ||
      !email ||
      !password ||
      !country_id ||
      !office_id ||
      !start_date ||
      !birth_date
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // validate contract_type
    if (contract_type && !["EMPLOYEE", "CONSULTANT"].includes(contract_type)) {
      return res.status(400).json({
        error: "Contract type must be either 'EMPLOYEE' or 'CONSULTANT'",
      });
    }

    const newUser = await createUser({
      first_name,
      last_name,
      email,
      password,
      country_id,
      office_id,
      start_date,
      birth_date,
      contract_type,
    });

    res.status(201).json(newUser);
  } catch (err) {
    console.error("Error creating user:", err);
    res.status(500).json({ error: "Error creating user" });
  }
}

// Update user
export async function editUser(req, res) {
  try {
    const { id } = req.params;
    const {
      first_name,
      last_name,
      email,
      password,
      country_id,
      office_id,
      contract_type,
    } = req.body;

    //at least 1 field must be changed to make an edition
    if (
      !first_name &&
      !last_name &&
      !email &&
      !password &&
      !country_id &&
      !office_id &&
      !contract_type
    ) {
      return res.status(400).json({ error: "No fields provided to update" });
    }

    // Validate contract_type if provided
    if (contract_type && !["EMPLOYEE", "CONSULTANT"].includes(contract_type)) {
      return res.status(400).json({
        error: "Contract type must be either 'EMPLOYEE' or 'CONSULTANT'",
      });
    }

    const updatedUser = await updateUser(id, {
      first_name,
      last_name,
      email,
      password,
      country_id,
      office_id,
      contract_type,
    });

    res.status(200).json(updatedUser);
  } catch (err) {
    console.error("Error updating user:", err);
    res.status(500).json({ error: "Error updating user" });
  }
}

// Delete user
export async function deleteUserController(req, res) {
  try {
    const { id } = req.params;

    const user = await deleteUser(id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json({ message: "User deleted successfully", user });
  } catch (err) {
    console.error("Error deleting user:", err);
    res.status(500).json({ error: "Error deleting user" });
  }
}

// Change temporary password
export async function changeTempPassword(req, res) {
  try {
    const { userId, newPassword } = req.body;

    if (!userId || !newPassword) {
      return res
        .status(400)
        .json({ error: "User ID and new password are required" });
    }

    if (newPassword.length < 6) {
      return res
        .status(400)
        .json({ error: "Password must be at least 6 characters long" });
    }

    // Hash the new password
    const validPassword = await bcrypt.hash(newPassword, 10);

    // Update password and set is_temp_password to false
    const updateResult = await pool.query(
      `UPDATE users 
       SET password = $1, is_temp_password = false
       WHERE id = $2 
       RETURNING id`,
      [validPassword, userId]
    );

    if (updateResult.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    // Get full user info
    const fullUser = await getUserById(userId);
    res
      .status(200)
      .json({ message: "Password updated successfully", user: fullUser });
  } catch (err) {
    console.error("Error updating temporary password:", err);
    res.status(500).json({ error: "Error updating password" });
  }
}
