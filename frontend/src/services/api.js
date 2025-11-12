// Base URL
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

let logoutFunction = null; // logout callback
let isLoggingOut = false; // prevent double-logout

export function setLogoutCallback(callback) {
  logoutFunction = callback;
}

// Handle 401/403 by logging out
function handleAuthError() {
  if (isLoggingOut) {
    return Promise.reject(new Error("Authentication failed - logging out"));
  }

  isLoggingOut = true;

  if (logoutFunction) {
    logoutFunction(true);
  } else {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.href = "/login";
  }

  setTimeout(() => {
    isLoggingOut = false;
  }, 1000);
}

// Request helper: adds token, handles errors, supports FormData
async function apiRequest(endpoint, options = {}) {
  const url = `${API_URL}${endpoint}`;
  const token = localStorage.getItem("token");

  // Is body FormData?
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;

  const headers = {
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(options.headers || {}),
  };

  // Default to JSON if not FormData
  if (!isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const config = {
    ...options,
    headers,
  };

  const response = await fetch(url, config);

  // Handle errors
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));

    // 401/403 -> logout
    if (response.status === 401 || response.status === 403) {
      console.log("Authentication error detected, logging out...");
      handleAuthError();
      const errorMessage =
        response.status === 401
          ? "Access denied. Please login again."
          : "Your session has expired. Please login again.";
      throw new Error(errorMessage);
    }

    // Backend error message
    const backendMessage =
      errorData.error ||
      errorData.message ||
      (errorData.details && errorData.details.message) ||
      null;

    throw new Error(backendMessage || `HTTP error! status: ${response.status}`);
  }

  // Parse JSON (if any)
  const data = await response.json().catch(() => null);
  return data;
}

// =====================
// AUTH
// =====================

export async function loginUser(email, password) {
  return apiRequest("/users/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

// USERS
export async function getUsers(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value && value !== "all") {
      params.append(key, value);
    }
  });

  const queryString = params.toString();
  return apiRequest(`/users${queryString ? `?${queryString}` : ""}`);
}

export async function createUser(userData) {
  return apiRequest("/users", {
    method: "POST",
    body: JSON.stringify(userData),
  });
}

export async function updateUser(userId, userData) {
  return apiRequest(`/users/${userId}`, {
    method: "PUT",
    body: JSON.stringify(userData),
  });
}

export async function deleteUser(userId) {
  return apiRequest(`/users/${userId}`, {
    method: "DELETE",
  });
}

export async function changeTempPassword(userId, newPassword) {
  return apiRequest("/users/change-temp-password", {
    method: "POST",
    body: JSON.stringify({ userId, newPassword }),
  });
}

// COUNTRIES
export async function getCountries() {
  return apiRequest("/countries");
}

export async function getCountryById(countryId) {
  return apiRequest(`/countries/${countryId}`);
}

export async function createCountry(countryData) {
  return apiRequest("/countries", {
    method: "POST",
    body: JSON.stringify(countryData),
  });
}

export async function updateCountry(countryId, countryData) {
  return apiRequest(`/countries/${countryId}`, {
    method: "PUT",
    body: JSON.stringify(countryData),
  });
}

// OFFICES
export async function getOffices() {
  return apiRequest("/offices");
}

export async function getOfficeById(officeId) {
  return apiRequest(`/offices/${officeId}`);
}

export async function getOfficesByCountry(countryId) {
  return apiRequest(`/offices/country/${countryId}`);
}

export async function createOffice(officeData) {
  return apiRequest("/offices", {
    method: "POST",
    body: JSON.stringify(officeData),
  });
}

export async function updateOffice(officeId, officeData) {
  return apiRequest(`/offices/${officeId}`, {
    method: "PUT",
    body: JSON.stringify(officeData),
  });
}

// ROLES
export async function getRoles() {
  return apiRequest("/roles");
}

// POLICIES
export async function getPoliciesByCountry(countryId) {
  return apiRequest(`/policies/country/${countryId}`);
}

export async function getPolicyById(policyId) {
  return apiRequest(`/policies/${policyId}`);
}

export async function createPolicy(policyData) {
  return apiRequest("/policies", {
    method: "POST",
    body: JSON.stringify(policyData),
  });
}

export async function updatePolicy(policyId, policyData) {
  return apiRequest(`/policies/${policyId}`, {
    method: "PUT",
    body: JSON.stringify(policyData),
  });
}

export async function deletePolicy(policyId) {
  return apiRequest(`/policies/${policyId}`, {
    method: "DELETE",
  });
}

export async function getTimeOffTypes() {
  return apiRequest("/policies/timeoff/types");
}

export async function getRuleTypesByTimeOffType(timeOffTypeId) {
  return apiRequest(`/policies/timeoff/${timeOffTypeId}/rule-types`);
}

export async function getPolicyRules(policyId) {
  return apiRequest(`/policies/${policyId}/rules`);
}

export async function createPolicyRule(ruleData) {
  return apiRequest("/policies/rules", {
    method: "POST",
    body: JSON.stringify(ruleData),
  });
}

export async function updatePolicyRule(ruleId, ruleData) {
  return apiRequest(`/policies/rules/${ruleId}`, {
    method: "PUT",
    body: JSON.stringify(ruleData),
  });
}

export async function deletePolicyRule(ruleId) {
  return apiRequest(`/policies/rules/${ruleId}`, {
    method: "DELETE",
  });
}

// HOLIDAYS
export async function getHolidaysByCountry(countryId, year = null) {
  const params = year ? `?year=${year}` : "";
  return apiRequest(`/holidays/country/${countryId}${params}`);
}

export async function getHolidayById(holidayId) {
  return apiRequest(`/holidays/${holidayId}`);
}

export async function createHoliday(holidayData) {
  return apiRequest("/holidays", {
    method: "POST",
    body: JSON.stringify(holidayData),
  });
}

export async function updateHoliday(holidayId, holidayData) {
  return apiRequest(`/holidays/${holidayId}`, {
    method: "PUT",
    body: JSON.stringify(holidayData),
  });
}

export async function deleteHoliday(holidayId) {
  return apiRequest(`/holidays/${holidayId}`, {
    method: "DELETE",
  });
}

export async function getUpcomingBirthdays(officeId, days = 30) {
  return apiRequest(`/holidays/birthdays/office/${officeId}?days=${days}`);
}

export async function checkHolidayDate(date, countryId, officeId = null) {
  const params = officeId ? `?officeId=${officeId}` : "";
  return apiRequest(`/holidays/check/${date}/country/${countryId}${params}`);
}

export async function getHolidaysForPeriod(countryId, options = {}) {
  const { officeId, startDate, endDate } = options;
  const params = new URLSearchParams();
  if (officeId) params.append("officeId", officeId);
  if (startDate) params.append("startDate", startDate);
  if (endDate) params.append("endDate", endDate);

  const queryString = params.toString();
  return apiRequest(
    `/holidays/country/${countryId}/period${
      queryString ? "?" + queryString : ""
    }`
  );
}

// BALANCES
export async function getUserTimeoffBalances(userId) {
  return apiRequest(`/balances/user/${userId}`);
}

export async function initializeUserBalances(userId, year = null) {
  return apiRequest(`/balances/user/${userId}/initialize`, {
    method: "POST",
    body: JSON.stringify({ year }),
  });
}

export async function getAllUsersBalances() {
  return apiRequest(`/balances/all`);
}

// TIME OFF REQUESTS
export async function getUserTimeOffRequests(userId) {
  return apiRequest(`/time-off-requests/user/${userId}`);
}

export async function getTimeOffRequestById(requestId) {
  return apiRequest(`/time-off-requests/${requestId}`);
}

export async function createTimeOffRequest(requestData) {
  const isForm = typeof FormData !== "undefined" && requestData instanceof FormData;
  return apiRequest(`/time-off-requests`, {
    method: "POST",
    body: isForm ? requestData : JSON.stringify(requestData),
  });
}

export async function updateTimeOffRequest(requestId, updateData) {
  return apiRequest(`/time-off-requests/${requestId}`, {
    method: "PUT",
    body: JSON.stringify(updateData),
  });
}

export async function deleteTimeOffRequest(requestId) {
  return apiRequest(`/time-off-requests/${requestId}`, {
    method: "DELETE",
  });
}

export async function getPolicyRulesForValidation(userId, timeOffTypeId) {
  return apiRequest(
    `/time-off-requests/policy-rules/${userId}/${timeOffTypeId}`
  );
}

export async function getAvailableTimeOffTypesForUser(userId) {
  return apiRequest(`/contract-time-off-types/user/${userId}`);
}

export async function getOfficeRequests(officeId, { status } = {}) {
  const params = new URLSearchParams();
  if (status) params.append("status", status);
  const qs = params.toString();
  return apiRequest(`/time-off-requests/office/${officeId}${qs ? `?${qs}` : ""}`);
}
