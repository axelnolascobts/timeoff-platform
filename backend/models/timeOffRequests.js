import pool from "../db.js";

// Get all requests for a user
export async function getUserTimeOffRequests(userId) {
  const query = `
    SELECT 
      tor.id,
      tor.user_id,
      tor.time_off_type_id,
      tor.start_date,
      tor.end_date,
      tor.total_days,
      tor.status,
      tor.client_approval,
      tor.office_id,
      tor.request_date,
      tor.reason,
      tor.is_holiday_request,
      tor.user_holiday_id,
      tot.name as time_off_type_name,
      tot.description as time_off_type_description,
      u.first_name,
      u.last_name,
      u.email,
      o.name as office_name,
      c.name as country_name
  FROM time_off_requests tor
  LEFT JOIN time_off_types tot ON tor.time_off_type_id = tot.id
    JOIN users u ON tor.user_id = u.id
    LEFT JOIN offices o ON tor.office_id = o.id
    LEFT JOIN countries c ON u.country_id = c.id
    WHERE tor.user_id = $1
    ORDER BY tor.start_date DESC
  `;
  const result = await pool.query(query, [userId]);
  return result.rows;
}

// Get request by ID
export async function getTimeOffRequestById(id) {
  const query = `
    SELECT 
      tor.*,
      tot.name as time_off_type_name,
      tot.description as time_off_type_description,
      -- Original holiday date: prefer stored original_date, else compute from holiday base and user year
      COALESCE(
        uh.original_date,
        CASE 
          WHEN h.id IS NULL THEN uh.date
          WHEN h.is_recurring THEN (uh.year || '-' || TO_CHAR(h.date, 'MM-DD'))::date
          ELSE h.date
        END
      ) as original_date,
      -- duplicate under a distinct alias to avoid any potential name collision
      COALESCE(
        uh.original_date,
        CASE 
          WHEN h.id IS NULL THEN uh.date
          WHEN h.is_recurring THEN (uh.year || '-' || TO_CHAR(h.date, 'MM-DD'))::date
          ELSE h.date
        END
      ) as original_holiday_date,
      h.date as holiday_base_date,
      uh.year as user_holiday_year,
      h.name as holiday_name,
      uh.name as user_holiday_name,
      u.first_name,
      u.last_name,
      u.email,
      o.name as office_name,
      c.name as country_name
  FROM time_off_requests tor
    LEFT JOIN time_off_types tot ON tor.time_off_type_id = tot.id
    LEFT JOIN user_holidays uh ON tor.user_holiday_id = uh.id
    LEFT JOIN holidays h ON uh.holiday_id = h.id
    JOIN users u ON tor.user_id = u.id
    LEFT JOIN offices o ON tor.office_id = o.id
    LEFT JOIN countries c ON u.country_id = c.id
    WHERE tor.id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

// Get office pending/in_review requests by officeId
export async function getOfficePendingRequests(officeId) {
  const query = `
    SELECT 
      tor.id,
      tor.user_id,
      tor.time_off_type_id,
      tor.start_date,
      tor.end_date,
      tor.total_days,
      tor.status,
      tor.client_approval,
      tor.office_id,
      tor.request_date,
      tor.reason,
      tor.is_holiday_request,
      tor.user_holiday_id,
      tot.name as time_off_type_name,
      tot.description as time_off_type_description,
      u.first_name,
      u.last_name,
      u.email,
      o.name as office_name,
      c.name as country_name
  FROM time_off_requests tor
  LEFT JOIN time_off_types tot ON tor.time_off_type_id = tot.id
    JOIN users u ON tor.user_id = u.id
    LEFT JOIN offices o ON tor.office_id = o.id
    LEFT JOIN countries c ON u.country_id = c.id
  WHERE tor.office_id = $1 AND (tor.status = 'requested' OR tor.status = 'in_review')
    ORDER BY tor.request_date DESC
  `;
  const result = await pool.query(query, [officeId]);
  return result.rows;
}

// Get office requests by officeId and a list of statuses
export async function getOfficeRequestsByStatus(officeId, statuses = []) {
  const query = `
    SELECT 
      tor.id,
      tor.user_id,
      tor.time_off_type_id,
      tor.start_date,
      tor.end_date,
      tor.total_days,
      tor.status,
      tor.client_approval,
      tor.office_id,
      tor.request_date,
      tor.reason,
      tor.is_holiday_request,
      tor.user_holiday_id,
      tot.name as time_off_type_name,
      tot.description as time_off_type_description,
      u.first_name,
      u.last_name,
      u.email,
      o.name as office_name,
      c.name as country_name
    FROM time_off_requests tor
    LEFT JOIN time_off_types tot ON tor.time_off_type_id = tot.id
    JOIN users u ON tor.user_id = u.id
    LEFT JOIN offices o ON tor.office_id = o.id
    LEFT JOIN countries c ON u.country_id = c.id
    WHERE tor.office_id = $1 
      AND ($2::text[] IS NULL OR tor.status::text = ANY($2::text[]))
    ORDER BY tor.request_date DESC
  `;
  // If statuses is empty, treat as no filter (the controller will set defaults)
  const normalized =
    Array.isArray(statuses) && statuses.length ? statuses : null;
  const result = await pool.query(query, [officeId, normalized]);
  return result.rows;
}
export async function createTimeOffRequest(requestData) {
  const {
    id,
    user_id,
    time_off_type_id,
    start_date,
    end_date,
    total_days,
    office_id,
    client_approval,
    request_date,
    reason,
    status = "pending", // Use provided status or default to "pending"
    is_holiday_request = false,
    user_holiday_id = null,
  } = requestData;

  const query = `
    INSERT INTO time_off_requests (
      id, 
      user_id, 
      time_off_type_id, 
      start_date, 
      end_date, 
      total_days, 
      status, 
      client_approval, 
      office_id, 
      request_date,
      reason,
      is_holiday_request,
      user_holiday_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    RETURNING *
  `;

  const result = await pool.query(query, [
    id,
    user_id,
    time_off_type_id,
    start_date,
    end_date,
    total_days,
    status, 
    client_approval,
    office_id,
    request_date,
    reason,
    is_holiday_request,
    user_holiday_id,
  ]);

  return result.rows[0];
}

// Update request
export async function updateTimeOffRequest(id, updateData) {
  const { status, client_approval } = updateData;

  const query = `
    UPDATE time_off_requests 
    SET 
      status = COALESCE($2, status),
      client_approval = COALESCE($3, client_approval)
    WHERE id = $1
    RETURNING *
  `;

  const result = await pool.query(query, [id, status, client_approval]);
  return result.rows[0];
}

// Delete request
export async function deleteTimeOffRequest(id) {
  const query = "DELETE FROM time_off_requests WHERE id = $1 RETURNING *";
  const result = await pool.query(query, [id]);
  return result.rows[0];
}

// Validate date availability (no overlap with other requests)
export async function validateDateAvailability(
  userId,
  startDate,
  endDate,
  excludeRequestId = null
) {
  let query = `
    SELECT COUNT(*) as conflicting_requests
    FROM time_off_requests 
    WHERE user_id = $1 
      AND status IN ('approved', 'requested', 'in_review')
      AND (
        (start_date <= $2 AND end_date >= $2) OR
        (start_date <= $3 AND end_date >= $3) OR
        (start_date >= $2 AND end_date <= $3)
      )
  `;

  const params = [userId, startDate, endDate];

  if (excludeRequestId) {
    query += ` AND id != $4`;
    params.push(excludeRequestId);
  }

  const result = await pool.query(query, params);
  return parseInt(result.rows[0].conflicting_requests) === 0;
}

// Get policy rules for validation
export async function getPolicyRulesForUser(userId, timeOffTypeId) {
  const query = `
    SELECT 
      pr.rule_value,
      rt.name as rule_name,
      rt.description as rule_description
    FROM policy_rules pr
    JOIN rule_types rt ON pr.rule_type_id = rt.id
    JOIN policies p ON pr.policy_id = p.id
    JOIN users u ON u.country_id = p.country_id AND u.contract_type = p.contract_type
    WHERE u.id = $1 
      AND p.time_off_type_id = $2
    ORDER BY rt.name
  `;

  const result = await pool.query(query, [userId, timeOffTypeId]);
  return result.rows;
}

// Get latest holiday change request per user_holiday_id for a user
export async function getLatestHolidayChangeRequestsByUser(userId) {
  const query = `
    SELECT DISTINCT ON (tor.user_holiday_id)
      tor.id,
      tor.user_id,
      tor.start_date,
      tor.end_date,
      tor.total_days,
      tor.status,
      tor.client_approval,
      tor.office_id,
      tor.request_date,
      tor.is_holiday_request,
      tor.user_holiday_id
    FROM time_off_requests tor
    WHERE tor.user_id = $1
      AND tor.is_holiday_request = true
      AND tor.user_holiday_id IS NOT NULL
    ORDER BY tor.user_holiday_id, tor.request_date DESC, tor.id DESC
  `;
  const result = await pool.query(query, [userId]);
  return result.rows;
}
