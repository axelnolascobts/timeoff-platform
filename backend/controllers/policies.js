import { v4 as uuidv4 } from "uuid";
import {
  getPoliciesByCountryId as getPoliciesByCountryIdModel,
  getPolicyById as getPolicyByIdModel,
  createPolicy as createPolicyModel,
  updatePolicy as updatePolicyModel,
  deletePolicy as deletePolicyModel,
  getAllTimeOffTypes as getAllTimeOffTypesModel,
  getRuleTypesByTimeOffTypeId as getRuleTypesByTimeOffTypeIdModel,
  getRuleTypesByTimeOffTypeAndCountry as getRuleTypesByTimeOffTypeAndCountryModel,
  getAllRuleTypes as getAllRuleTypesModel,
  getPolicyRulesByPolicyId as getPolicyRulesByPolicyIdModel,
  getAvailableTimeOffTypesForUser as getAvailableTimeOffTypesForUserModel,
  createPolicyRule as createPolicyRuleModel,
  updatePolicyRule as updatePolicyRuleModel,
  deletePolicyRule as deletePolicyRuleModel,
  deletePolicyRulesByPolicyId as deletePolicyRulesByPolicyIdModel,
  insertVacationIncreaseRuleType as insertVacationIncreaseRuleTypeModel,
  checkPolicyExists as checkPolicyExistsModel,
} from "../models/policies.js";

// List policies by country
export async function getPoliciesByCountryId(req, res) {
  const { countryId } = req.params;
  try {
    const policies = await getPoliciesByCountryIdModel(countryId);
    res.status(200).json(policies);
  } catch (error) {
    console.error("Error fetching policies:", error);
    res.status(500).json({ error: "Error fetching policies" });
  }
}

// Get policy
export async function getPolicyById(req, res) {
  const { id } = req.params;
  try {
    const policy = await getPolicyByIdModel(id);
    if (!policy) return res.status(404).json({ error: "Policy not found" });
    res.status(200).json(policy);
  } catch (error) {
    console.error("Error fetching policy:", error);
    res.status(500).json({ error: "Error fetching policy" });
  }
}

// Create policy
export async function createPolicy(req, res) {
  const { time_off_type_id, country_id, name, contract_type } = req.body;

  if (!time_off_type_id || !country_id || !name || !contract_type) {
    return res.status(400).json({
      error:
        "Time off type ID, country ID, name, and contract type are required",
    });
  }

  try {
    const policy = await createPolicyModel({
      id: uuidv4(),
      time_off_type_id,
      country_id,
      name,
      contract_type,
    });

    res.status(201).json(policy);
  } catch (error) {
    console.error("Error creating policy:", error);

    // duplicate policy
    if (
      error.message.includes("A policy already exists for this combination")
    ) {
      return res.status(409).json({
        error: error.message,
        type: "DUPLICATE_POLICY",
      });
    }

    // DB unique constraint
    if (error.code === "23505") {
      return res.status(409).json({
        error:
          "A policy already exists for this combination of country, contract type, and time off type",
        type: "DUPLICATE_POLICY",
      });
    }

    res.status(500).json({ error: "Error creating policy" });
  }
}

// Update policy
export async function updatePolicy(req, res) {
  const { id } = req.params;
  const { time_off_type_id, name, contract_type } = req.body;

  if (!time_off_type_id || !name || !contract_type) {
    return res.status(400).json({
      error: "Time off type ID, name, and contract type are required",
    });
  }

  try {
    const policy = await updatePolicyModel(id, {
      time_off_type_id,
      name,
      contract_type,
    });

    if (!policy) return res.status(404).json({ error: "Policy not found" });

    res.status(200).json(policy);
  } catch (error) {
    console.error("Error updating policy:", error);

    // Check if it's a duplicate policy error
    if (
      error.message.includes("A policy already exists for this combination")
    ) {
      return res.status(409).json({
        error: error.message,
        type: "DUPLICATE_POLICY",
      });
    }

    // Check if policy not found
    if (error.message.includes("Policy not found")) {
      return res.status(404).json({ error: "Policy not found" });
    }

    // Check for database constraint violations
    if (error.code === "23505") {
      // PostgreSQL unique constraint violation
      return res.status(409).json({
        error:
          "A policy already exists for this combination of country, contract type, and time off type",
        type: "DUPLICATE_POLICY",
      });
    }

    res.status(500).json({ error: "Error updating policy" });
  }
}

// Delete policy
export async function deletePolicy(req, res) {
  const { id } = req.params;
  try {
    const policy = await deletePolicyModel(id);
    if (!policy) return res.status(404).json({ error: "Policy not found" });
    res.status(200).json({ message: "Policy deleted successfully" });
  } catch (error) {
    console.error("Error deleting policy:", error);
    res.status(500).json({ error: "Error deleting policy" });
  }
}

// List time off types
export async function getAllTimeOffTypes(req, res) {
  try {
    const timeOffTypes = await getAllTimeOffTypesModel();
    res.status(200).json(timeOffTypes);
  } catch (error) {
    console.error("Error fetching time off types:", error);
    res.status(500).json({ error: "Error fetching time off types" });
  }
}

// Rule types by time off type
export async function getRuleTypesByTimeOffTypeId(req, res) {
  const { timeOffTypeId } = req.params;
  try {
    const ruleTypes = await getRuleTypesByTimeOffTypeIdModel(timeOffTypeId);
    res.status(200).json(ruleTypes);
  } catch (error) {
    console.error("Error fetching rule types:", error);
    res.status(500).json({ error: "Error fetching rule types" });
  }
}

// Rule types filtered by country
export async function getRuleTypesByTimeOffTypeAndCountry(req, res) {
  const { timeOffTypeId, countryId } = req.params;
  try {
    const ruleTypes = await getRuleTypesByTimeOffTypeAndCountryModel(
      timeOffTypeId,
      countryId
    );
    res.status(200).json(ruleTypes);
  } catch (error) {
    console.error("Error fetching filtered rule types:", error);
    res.status(500).json({ error: "Error fetching filtered rule types" });
  }
}

// List rule types
export async function getAllRuleTypes(req, res) {
  try {
    const ruleTypes = await getAllRuleTypesModel();
    res.status(200).json(ruleTypes);
  } catch (error) {
    console.error("Error fetching all rule types:", error);
    res.status(500).json({ error: "Error fetching all rule types" });
  }
}

// Policy rules
export async function getPolicyRulesByPolicyId(req, res) {
  const { policyId } = req.params;
  try {
    const policyRules = await getPolicyRulesByPolicyIdModel(policyId);
    res.status(200).json(policyRules);
  } catch (error) {
    console.error("Error fetching policy rules:", error);
    res.status(500).json({ error: "Error fetching policy rules" });
  }
}

// Available time off types for user
export async function getAvailableTimeOffTypesForUser(req, res) {
  const { userId } = req.params;
  try {
    const timeOffTypes = await getAvailableTimeOffTypesForUserModel(userId);
    res.status(200).json(timeOffTypes);
  } catch (error) {
    console.error("Error fetching user time off types:", error);
    res.status(500).json({ error: "Error fetching user time off types" });
  }
}

// Create policy rule
export async function createPolicyRule(req, res) {
  const { policy_id, rule_type_id, rule_value } = req.body;

  if (!policy_id || !rule_type_id || rule_value === undefined) {
    return res.status(400).json({
      error: "Policy ID, rule type ID, and rule value are required",
    });
  }

  try {
    const policyRule = await createPolicyRuleModel({
      policy_id,
      rule_type_id,
      rule_value: parseInt(rule_value),
    });
    res.status(201).json(policyRule);
  } catch (error) {
    console.error("Error creating policy rule:", error);
    if (error.code === "23503") {
      // Foreign key violation
      return res.status(400).json({ error: "Invalid policy or rule type ID." });
    }
    res.status(500).json({ error: "Error creating policy rule" });
  }
}

// Update policy rule
export async function updatePolicyRule(req, res) {
  const { id } = req.params;
  const { rule_value } = req.body;

  if (rule_value === undefined) {
    return res.status(400).json({
      error: "Rule value is required",
    });
  }

  try {
    const policyRule = await updatePolicyRuleModel(id, {
      rule_value: parseInt(rule_value),
    });
    if (!policyRule) {
      return res.status(404).json({ error: "Policy rule not found" });
    }
    res.status(200).json(policyRule);
  } catch (error) {
    console.error("Error updating policy rule:", error);
    res.status(500).json({ error: "Error updating policy rule" });
  }
}

// Delete policy rule
export async function deletePolicyRule(req, res) {
  const { id } = req.params;
  try {
    const policyRule = await deletePolicyRuleModel(id);
    if (!policyRule) {
      return res.status(404).json({ error: "Policy rule not found" });
    }
    res.status(200).json({ message: "Policy rule deleted successfully" });
  } catch (error) {
    console.error("Error deleting policy rule:", error);
    res.status(500).json({ error: "Error deleting policy rule" });
  }
}

// Delete policy rules by policy ID
export async function deletePolicyRulesByPolicyId(req, res) {
  const { policyId } = req.params;

  try {
    const deletedCount = await deletePolicyRulesByPolicyIdModel(policyId);
    if (deletedCount === 0) {
      return res
        .status(404)
        .json({ error: "No rules found for the given policy ID." });
    }
    res.status(200).json({ message: "Policy rules deleted successfully." });
  } catch (error) {
    console.error("Error deleting policy rules:", error);
    res.status(500).json({ error: "Error deleting policy rules" });
  }
}

// Insert vacation increase rule type
export async function insertVacationIncreaseRuleType(req, res) {
  try {
    const ruleType = await insertVacationIncreaseRuleTypeModel();
    if (ruleType) {
      res.status(201).json({
        message: "Vacation increase rule type created successfully",
        ruleType,
      });
    } else {
      res.status(200).json({
        message: "Vacation increase rule type already exists",
      });
    }
  } catch (error) {
    console.error("Error inserting vacation increase rule type:", error);
    res
      .status(500)
      .json({ error: "Error inserting vacation increase rule type" });
  }
}

// Check policy existence
export async function checkPolicyExists(req, res) {
  const { countryId, contractType, timeOffTypeId } = req.params;
  const { excludePolicyId } = req.query;

  try {
    const existingPolicy = await checkPolicyExistsModel(
      countryId,
      contractType,
      timeOffTypeId,
      excludePolicyId
    );

    res.status(200).json({
      exists: !!existingPolicy,
      policy: existingPolicy || null,
    });
  } catch (error) {
    console.error("Error checking policy existence:", error);
    res.status(500).json({ error: "Error checking policy existence" });
  }
}
