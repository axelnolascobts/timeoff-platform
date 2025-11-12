import {
  getTimeOffTypesByContract,
  getTimeOffTypeById,
} from "../models/contractRelationTypes.js";
import { getUserById } from "../models/users.js";
import { getUserBalances } from "../models/balances.js";

// Return time off types for a contract
export async function getTimeOffTypesForContract(req, res) {
  try {
    const { contractType } = req.params;

    // validate contract type
    if (!["EMPLOYEE", "CONSULTANT"].includes(contractType)) {
      return res.status(400).json({
        error: "Contract type must be either 'EMPLOYEE' or 'CONSULTANT'",
      });
    }

    const timeOffTypes = await getTimeOffTypesByContract(contractType);
    res.status(200).json(timeOffTypes);
  } catch (error) {
    console.error("Error fetching time off types for contract:", error);
    res.status(500).json({ error: "Error fetching time off types" });
  }
}

// Return user's available time off types
export async function getTimeOffTypesForUser(req, res) {
  try {
    const { userId } = req.params;

    // get user
    const user = await getUserById(userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    // validate contract type
    if (!["EMPLOYEE", "CONSULTANT"].includes(user.contract_type)) {
      return res.status(400).json({
        error: "Invalid contract type for user",
      });
    }

    // get time off types & balances
    const allTimeOffTypes = await getTimeOffTypesByContract(user.contract_type);
    const userBalances = await getUserBalances(userId);

    // filter to available ones
    const availableTimeOffTypes = allTimeOffTypes.filter((timeOffType) => {
      const balance = userBalances.find(
        (b) => b.time_off_type_id === timeOffType.id
      );
      return balance && balance.available_days > 0;
    });

    // Additionally: include 'Additional Days' type if the user has available days
    const ADDITIONAL_DAYS_ID = "66e9f990-28ec-4834-9996-b6f8f0414597";
    const additionalBalance = userBalances.find(
      (b) => b.time_off_type_id === ADDITIONAL_DAYS_ID && b.available_days > 0
    );

    if (additionalBalance) {
      // fetch the Additional Days type directly (it's excluded from contract-based list)
      const additionalType = await getTimeOffTypeById(ADDITIONAL_DAYS_ID);
      if (additionalType) {
        // only add if not already present
        const exists = availableTimeOffTypes.some(
          (t) => t.id === additionalType.id
        );
        if (!exists) availableTimeOffTypes.push(additionalType);
      }
    }

    res.status(200).json(availableTimeOffTypes);
  } catch (error) {
    console.error("Error fetching time off types for user:", error);
    res.status(500).json({ error: "Error fetching time off types" });
  }
}
