import pool from "../db.js";

// Exclude policies with the 'additional days' time off type
const ADDITIONAL_DAYS_ID = "66e9f990-28ec-4834-9996-b6f8f0414597";

// Get all policies for a country with contract type
export async function getPoliciesByCountryId(countryId) {
  const query = `
    SELECT 
      p.id,
      p.name,
      p.country_id,
      p.contract_type,
      tot.id as time_off_type_id,
      tot.name as time_off_type_name,
      tot.description as time_off_type_description,
      c.name as country_name,
      c.year_type as country_year_type
    FROM policies p
    JOIN time_off_types tot ON p.time_off_type_id = tot.id
    JOIN countries c ON p.country_id = c.id
    WHERE p.country_id = $1 AND tot.id != $2
    ORDER BY tot.name, p.name
  `;
  const result = await pool.query(query, [countryId, ADDITIONAL_DAYS_ID]);
  return result.rows;
}

// Get policy by ID
export async function getPolicyById(id) {
  const query = `
    SELECT 
      p.*,
      tot.name as time_off_type_name,
      c.name as country_name,
      c.year_type as country_year_type
    FROM policies p
    JOIN time_off_types tot ON p.time_off_type_id = tot.id
    JOIN countries c ON p.country_id = c.id
    WHERE p.id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

// Get available time off types for user's contract type
export async function getAvailableTimeOffTypesForUser(userId) {
  const query = `
    SELECT DISTINCT
      tot.id,
      tot.name,
      tot.description,
      tot.impacts_balance,
      tot.is_paid,
      u.contract_type
    FROM time_off_types tot
    JOIN contract_time_off_types ctot ON tot.id = ctot.time_off_type_id
    JOIN users u ON ctot.contract_type = u.contract_type
    WHERE u.id = $1
    ORDER BY tot.name
  `;
  const result = await pool.query(query, [userId]);
  return result.rows;
}

// Check if policy exists for the same combination
export async function checkPolicyExists(
  country_id,
  contract_type,
  time_off_type_id,
  excludePolicyId = null
) {
  let query = `
    SELECT id, name FROM policies 
    WHERE country_id = $1 AND contract_type = $2 AND time_off_type_id = $3
  `;
  const params = [country_id, contract_type, time_off_type_id];

  if (excludePolicyId) {
    query += ` AND id != $4`;
    params.push(excludePolicyId);
  }

  const result = await pool.query(query, params);
  return result.rows[0];
}

// Create new policy
export async function createPolicy(policy) {
  const { id, time_off_type_id, country_id, name, contract_type } = policy;

  // Check if policy already exists for this combination
  const existingPolicy = await checkPolicyExists(
    country_id,
    contract_type,
    time_off_type_id
  );
  if (existingPolicy) {
    throw new Error(
      `A policy already exists for this combination: "${existingPolicy.name}"`
    );
  }

  const query = `
    INSERT INTO policies (id, time_off_type_id, country_id, name, contract_type)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `;
  const result = await pool.query(query, [
    id,
    time_off_type_id,
    country_id,
    name,
    contract_type,
  ]);
  return result.rows[0];
}

// Update policy
export async function updatePolicy(id, policy) {
  const { time_off_type_id, name, contract_type } = policy;

  // Get the current policy to get country_id
  const currentPolicy = await getPolicyById(id);
  if (!currentPolicy) {
    throw new Error("Policy not found");
  }

  // Check if another policy already exists for this combination (excluding current policy)
  const existingPolicy = await checkPolicyExists(
    currentPolicy.country_id,
    contract_type,
    time_off_type_id,
    id
  );
  if (existingPolicy) {
    throw new Error(
      `A policy already exists for this combination: "${existingPolicy.name}"`
    );
  }

  const query = `
    UPDATE policies 
    SET time_off_type_id = $2, name = $3, contract_type = $4
    WHERE id = $1
    RETURNING *
  `;
  const result = await pool.query(query, [
    id,
    time_off_type_id,
    name,
    contract_type,
  ]);
  return result.rows[0];
}

// Delete policy (physical delete)
export async function deletePolicy(id) {
  // First delete all policy rules associated with this policy
  await deletePolicyRulesByPolicyId(id);

  // Then delete the policy itself
  const query = "DELETE FROM policies WHERE id = $1 RETURNING *";
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

// Get all time off types
export async function getAllTimeOffTypes() {
  const query = "SELECT * FROM time_off_types ORDER BY name";
  const result = await pool.query(query);
  return result.rows;
}

// Get rule types by time off type ID
export async function getRuleTypesByTimeOffTypeId(timeOffTypeId) {
  const query = `
    SELECT * FROM rule_types 
    WHERE time_off_type_id = $1 AND active = true
    ORDER BY name
  `;
  const result = await pool.query(query, [timeOffTypeId]);
  return result.rows;
}

// Get rule types by time off type ID and country type
export async function getRuleTypesByTimeOffTypeAndCountry(
  timeOffTypeId,
  countryId
) {
  const query = `
    SELECT rt.*, c.year_type as country_year_type
    FROM rule_types rt
    CROSS JOIN countries c
    WHERE rt.time_off_type_id = $1 
      AND rt.active = true 
      AND c.id = $2
      AND (
        c.year_type = 'ANNIVERSARY' 
        OR (c.year_type = 'CALENDAR' AND rt.name NOT IN ('Min seniority (months)', 'Vacation increase per year'))
      )
    ORDER BY rt.name
  `;
  const result = await pool.query(query, [timeOffTypeId, countryId]);
  return result.rows;
}

// Get all rule types
export async function getAllRuleTypes() {
  const query = `
    SELECT * FROM rule_types 
    WHERE active = true
    ORDER BY name
  `;
  const result = await pool.query(query);
  return result.rows;
}

// Get policy rules by policy ID
export async function getPolicyRulesByPolicyId(policyId) {
  const query = `
    SELECT 
      pr.id,
      pr.policy_id,
      pr.rule_value,
      pr.rule_type_id,
      rt.name as rule_type,
      rt.description as rule_description,
      rt.default_value as rule_type_default_value
    FROM policy_rules pr
    JOIN rule_types rt ON pr.rule_type_id = rt.id
    WHERE pr.policy_id = $1
    ORDER BY rt.name
  `;
  const result = await pool.query(query, [policyId]);
  return result.rows;
}

// Create policy rule
export async function createPolicyRule(policyRule) {
  const { id, policy_id, rule_type_id, rule_value } = policyRule;

  // Check if rule already exists for this policy
  const checkQuery = `
    SELECT id FROM policy_rules 
    WHERE policy_id = $1 AND rule_type_id = $2
  `;
  const existingRule = await pool.query(checkQuery, [policy_id, rule_type_id]);

  if (existingRule.rows.length > 0) {
    throw new Error("Rule already exists for this policy");
  }

  const query = `
    INSERT INTO policy_rules (id, policy_id, rule_type_id, rule_value)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `;
  const result = await pool.query(query, [
    id,
    policy_id,
    rule_type_id,
    rule_value,
  ]);
  return result.rows[0];
}

// Update policy rule
export async function updatePolicyRule(id, policyRule) {
  const { rule_value } = policyRule;
  const query = `
    UPDATE policy_rules 
    SET rule_value = $1
    WHERE id = $2
    RETURNING *
  `;
  const result = await pool.query(query, [rule_value, id]);
  return result.rows[0];
}

// Delete policy rule
export async function deletePolicyRule(id) {
  const query = "DELETE FROM policy_rules WHERE id = $1 RETURNING *";
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

// Delete all policy rules for a policy
export async function deletePolicyRulesByPolicyId(policyId) {
  const query = "DELETE FROM policy_rules WHERE policy_id = $1";
  const result = await pool.query(query, [policyId]);
  return result.rowCount;
}

// Insert the new vacation increase rule type
export async function insertVacationIncreaseRuleType() {
  const query = `
    INSERT INTO rule_types (
      id, 
      time_off_type_id, 
      name, 
      description, 
      default_value, 
      active
    )
    VALUES (
      '7fd7b2f8-0b9a-42e8-a7f8-f5c0d8e719c4',  
      'bd128e87-446e-4c6c-997a-c7a5f42276cc', 
      'Vacation increase per year',
      'Number of additional vacation days added per anniversary year after the first one (for anniversary-based schemes).',
      2, 
      true
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING *
  `;
  const result = await pool.query(query);
  return result.rows[0];
}
