import { getAllRoles as getAllRolesModel } from "../models/roles.js";

// List roles
export async function getAllRoles(req, res) {
  try {
    const roles = await getAllRolesModel();
    res.status(200).json(roles);
  } catch (error) {
    console.error("Error getting roles:", error);
    res.status(500).json({ error: "Error getting roles" });
  }
}
