// Normalize to local midnight
function normalizeDate(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
import { useState, useEffect, useCallback } from "react";
import { X, Clip } from "../../assets/accessIcons";
import { showError, showSuccess } from "../../services/alerts";
import {
  getAvailableTimeOffTypesForUser,
  getUserTimeoffBalances,
  getPolicyRulesForValidation,
  createTimeOffRequest,
} from "../../services/api";
import ModalLayout from "../shared/ModalLayout";

// Business-day helpers
const isWeekday = (date) => {
  const day = date.getDay();
  return day !== 0 && day !== 6;
};

const addWeekdays = (startDate, days) => {
  let result = new Date(startDate);
  let addedDays = 0;

  while (addedDays < days) {
    result.setDate(result.getDate() + 1);
    if (isWeekday(result)) {
      addedDays++;
    }
  }

  return result;
};

const countWeekdaysBetween = (startDate, endDate) => {
  let count = 0;
  // Normalize to local midnight
  let current = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate(),
    0,
    0,
    0,
    0
  );
  const end = new Date(
    endDate.getFullYear(),
    endDate.getMonth(),
    endDate.getDate(),
    0,
    0,
    0,
    0
  );

  while (current <= end) {
    const dayOfWeek = current.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count++;
    }
    current.setDate(current.getDate() + 1);
  }

  return count;
};

const formatDateForInput = (date) => {
  return date.toISOString().split("T")[0];
};

// New time off request modal
export default function TimeOffRequestModal({
  isOpen,
  onClose,
  user,
  onRequestCreated,
  requests = [],
}) {
  const [formData, setFormData] = useState({
    time_off_type_id: "",
    start_date: "",
    end_date: "",
    client_approval: null, // Required client approval
    reason: "",
  });

  const [timeOffTypes, setTimeOffTypes] = useState([]);
  const [policyRules, setPolicyRules] = useState([]);
  const [userBalances, setUserBalances] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [filePreview, setFilePreview] = useState(null);

  // Date constraints
  const [minStartDate, setMinStartDate] = useState("");
  const [maxEndDate, setMaxEndDate] = useState("");
  const [maxConsecutiveDays, setMaxConsecutiveDays] = useState(null);

  // Available balance for selected type
  const getAvailableBalance = useCallback(() => {
    if (formData.time_off_type_id && userBalances.length > 0) {
      const balance = userBalances.find(
        (b) => b.time_off_type_id === formData.time_off_type_id
      );
      return balance ? balance.available_days : 0;
    }
    return 0;
  }, [formData.time_off_type_id, userBalances]);

  // Load types and balances on open
  useEffect(() => {
    const loadTimeOffData = async () => {
      if (isOpen && user?.id) {
        try {
          // Load available time off types
          const typesData = await getAvailableTimeOffTypesForUser(user.id);
          setTimeOffTypes(Array.isArray(typesData) ? typesData : []);

          // Load user balances
          const balancesData = await getUserTimeoffBalances(user.id);
          setUserBalances(Array.isArray(balancesData) ? balancesData : []);
        } catch (error) {
          console.error("Error loading time off data:", error);
          showError("Error loading time off information");
          setTimeOffTypes([]);
          setUserBalances([]);
        }
      }
    };

    loadTimeOffData();
  }, [isOpen, user]);

  // Load rules when type changes
  useEffect(() => {
    const loadPolicyRules = async () => {
      if (formData.time_off_type_id && user?.id) {
        try {
          const data = await getPolicyRulesForValidation(
            user.id,
            formData.time_off_type_id
          );
          setPolicyRules(Array.isArray(data) ? data : []);
        } catch (error) {
          console.error("Error loading policy rules:", error);
        }
      } else {
        setPolicyRules([]);
      }
    };

    loadPolicyRules();
  }, [formData.time_off_type_id, user]);

  // Compute allowed dates
  useEffect(() => {
    if (policyRules.length > 0) {
      const minimumNoticeRule = policyRules.find(
        (rule) => rule.rule_name === "Minimum notice days"
      );
      const maxConsecutiveRule = policyRules.find(
        (rule) => rule.rule_name === "Maximum consecutive days"
      );

      if (minimumNoticeRule) {
        const noticeDays = parseInt(minimumNoticeRule.rule_value);
        const today = new Date();
        const minDate = addWeekdays(today, noticeDays);
        setMinStartDate(formatDateForInput(minDate));
      } else {
        setMinStartDate("");
      }

      if (maxConsecutiveRule) {
        const policyMaxDays = parseInt(maxConsecutiveRule.rule_value);
        const availableBalance = getAvailableBalance();
        // min(policy, balance)
        const effectiveMaxDays =
          availableBalance > 0
            ? Math.min(policyMaxDays, availableBalance)
            : policyMaxDays;
        setMaxConsecutiveDays(effectiveMaxDays);
      } else {
        setMaxConsecutiveDays(getAvailableBalance() || null);
      }
    } else {
      setMinStartDate("");
      setMaxConsecutiveDays(getAvailableBalance() || null);
    }
  }, [
    policyRules,
    userBalances,
    formData.time_off_type_id,
    getAvailableBalance,
  ]);

  // Compute max end date
  useEffect(() => {
    if (formData.start_date && maxConsecutiveDays) {
      const startDate = new Date(formData.start_date);
      // Add (max consecutive days - 1) to start date
      const maxEnd = addWeekdays(startDate, maxConsecutiveDays - 1);
      setMaxEndDate(formatDateForInput(maxEnd));
    } else {
      setMaxEndDate("");
    }
  }, [formData.start_date, maxConsecutiveDays]);

  // Reset on close
  useEffect(() => {
    if (!isOpen) {
      setFormData({
        time_off_type_id: "",
        start_date: "",
        end_date: "",
        client_approval: null,
        reason: "",
      });
      setErrors({});
      setFilePreview(null);
      setPolicyRules([]);
    }
  }, [isOpen]);

  // Handle inputs
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    // Auto-suggest end date
    if (name === "start_date" && value && maxConsecutiveDays) {
      const startDate = new Date(value);
      const availableBalance = getAvailableBalance();
      // min(policy, balance, 5)
      const suggestedDays = Math.min(maxConsecutiveDays, availableBalance, 5);

      if (suggestedDays > 0) {
        const suggestedEndDate = addWeekdays(startDate, suggestedDays - 1);
        setFormData((prev) => ({
          ...prev,
          end_date: formatDateForInput(suggestedEndDate),
        }));
      }
    }

    // Validate overlap
    if ((name === "start_date" || name === "end_date") && value) {
      const newStartStr = name === "start_date" ? value : formData.start_date;
      const newEndStr = name === "end_date" ? value : formData.end_date;
      if (newStartStr && newEndStr) {
        const newStart = new Date(newStartStr);
        const newEnd = new Date(newEndStr);
        if (!isNaN(newStart) && !isNaN(newEnd)) {
          const hasOverlap = requests.some((req) => {
            if (req.user_id !== user.id) return false;
            const reqStart = normalizeDate(req.start_date);
            const reqEnd = normalizeDate(req.end_date);
            const start = normalizeDate(newStart);
            const end = normalizeDate(newEnd);
            return (
              (start >= reqStart && start <= reqEnd) ||
              (end >= reqStart && end <= reqEnd) ||
              (start <= reqStart && end >= reqEnd)
            );
          });
          if (hasOverlap) {
            showError(
              "You already have a time off request for one or more of the selected dates. Please choose different dates."
            );
          }
        }
      }
    }

    // Clear field error
    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: "",
      }));
    }
  };

  // File upload
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        showError("Please select an image file");
        return;
      }

      if (file.size > 20 * 1024 * 1024) {
        showError("File size must be less than 20MB");
        return;
      }

      setFormData((prev) => ({
        ...prev,
        client_approval: file,
      }));

      const reader = new FileReader();
      reader.onload = (e) => {
        setFilePreview(e.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  // Validate form
  const validateForm = () => {
    const newErrors = {};

    if (!formData.time_off_type_id) {
      newErrors.time_off_type_id = "Please select a time off type";
    }

    if (!formData.start_date) {
      newErrors.start_date = "Start date is required";
    }

    if (!formData.end_date) {
      newErrors.end_date = "End date is required";
    }

    // Require client approval
    if (!formData.client_approval) {
      newErrors.client_approval = "Client approval is required";
      showError("Client approval is required");
    }

    if (formData.start_date && formData.end_date) {
      const startDate = new Date(formData.start_date);
      const endDate = new Date(formData.end_date);

      // Overlap check
      const hasOverlap = requests.some((req) => {
        if (req.user_id !== user.id) return false;
        const reqStart = normalizeDate(req.start_date);
        const reqEnd = normalizeDate(req.end_date);
        const newStart = normalizeDate(startDate);
        const newEnd = normalizeDate(endDate);
        // Overlap rule: any day within the new range inside existing range
        return newStart <= reqEnd && newEnd >= reqStart;
      });
      if (hasOverlap) {
        showError(
          "You already have a time off request for one or more of the selected dates. Please choose different dates."
        );
      }

      // Note: minimum notice validation handled via input min date

      // Validate maximum consecutive days
      const maxConsecutiveRule = policyRules.find(
        (rule) => rule.rule_name === "Maximum consecutive days"
      );
      if (maxConsecutiveRule) {
        const maxDays = parseInt(maxConsecutiveRule.rule_value);
        const requestedDays = countWeekdaysBetween(startDate, endDate);

        if (requestedDays > maxDays) {
          newErrors.end_date = `Cannot request more than ${maxDays} consecutive business days. You are requesting ${requestedDays} days.`;
        }
      }

      // Validate available balance
      const availableBalance = getAvailableBalance();
      const requestedDays = countWeekdaysBetween(startDate, endDate);

      if (availableBalance > 0 && requestedDays > availableBalance) {
        newErrors.end_date = `Insufficient balance. You have ${availableBalance} days available but are requesting ${requestedDays} days.`;
      }

      // min(policy, balance)
      if (maxConsecutiveRule && availableBalance > 0) {
        const maxDays = parseInt(maxConsecutiveRule.rule_value);
        const effectiveMaxDays = Math.min(maxDays, availableBalance);

        if (requestedDays > effectiveMaxDays) {
          newErrors.end_date = `Cannot request more than ${effectiveMaxDays} days (limited by ${
            effectiveMaxDays === maxDays ? "policy" : "available balance"
          }).`;
        }
      }
    }

    // Show errors as alerts
    Object.values(newErrors).forEach((msg) => {
      if (msg) showError(msg);
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Submit form
  const sendForm = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsLoading(true);

    try {
      // Send FormData via centralized API
      const form = new FormData();
      form.append("user_id", user.id);
      form.append("time_off_type_id", formData.time_off_type_id);
      form.append("start_date", formData.start_date);
      form.append("end_date", formData.end_date);
      form.append("reason", formData.reason);
      // total_days computed server-side
      if (formData.client_approval) {
        form.append("client_approval", formData.client_approval);
      }
      // Set status 'requested'
      form.append("status", "requested");

      const response = await createTimeOffRequest(form);

      if (response && response.request) {
        showSuccess("Time off request submitted successfully!");
        onRequestCreated();
        onClose();
      } else {
        const errorData = response && response.error;
        showError(errorData || "Error creating request");
      }
    } catch (error) {
      console.error("Error submitting request:", error);
      showError("Error submitting request");
    } finally {
      setIsLoading(false);
    }
  };

  // Modal footer
  const footer = (
    <button
      type="submit"
      className="submitBtn"
      form="timeoff-request-form"
      disabled={isLoading}
    >
      {isLoading ? "Submitting..." : "Submit Request"}
    </button>
  );

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title="New Time Off Request"
      maxWidth="600px"
      footer={footer}
    >
      <form onSubmit={sendForm} className="modalForm" id="timeoff-request-form">
        <div className="formSection">
          <h3 className="sectionTitle">Request Details</h3>
          <div className="formField">
            <label htmlFor="time_off_type_id">
              Time Off Type <span className="required">*</span>
            </label>
            <select
              id="time_off_type_id"
              name="time_off_type_id"
              value={formData.time_off_type_id}
              onChange={handleInputChange}
              className="formInput"
              required
            >
              <option value="">Select a time off type</option>
              {timeOffTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="formSection">
          <h3 className="sectionTitle">Select Dates</h3>
          {formData.time_off_type_id && (
            <div className="info-box">
              <span className="info-text">
                Available:{" "}
                <strong className="info-strong">
                  {getAvailableBalance()} days
                </strong>
              </span>
            </div>
          )}
          <div className="formGrid">
            <div className="formField">
              <label htmlFor="start_date">
                Start Date <span className="required">*</span>
              </label>
              <input
                type="date"
                id="start_date"
                name="start_date"
                value={formData.start_date}
                onChange={handleInputChange}
                className="formInput"
                min={minStartDate || new Date().toISOString().split("T")[0]}
                required
              />
            </div>
            <div className="formField">
              <label htmlFor="end_date">
                End Date <span className="required">*</span>
              </label>
              <input
                type="date"
                id="end_date"
                name="end_date"
                value={formData.end_date}
                onChange={handleInputChange}
                className="formInput"
                min={
                  formData.start_date ||
                  minStartDate ||
                  new Date().toISOString().split("T")[0]
                }
                max={maxEndDate || undefined}
                required
              />
              {(() => {
                const parseInputDate = (dateStr) => {
                  if (!dateStr) return null;
                  const [y, m, d] = dateStr.split("-").map(Number);
                  return new Date(y, m - 1, d, 0, 0, 0, 0);
                };
                const s = parseInputDate(formData.start_date);
                const e = parseInputDate(formData.end_date);
                const hasRange = !!(s && e && s <= e);
                if (!formData.time_off_type_id || !hasRange) return null;
                const requestedDays = countWeekdaysBetween(s, e);
                const available = getAvailableBalance();
                const remaining = available - requestedDays;
                return (
                  <div className="request-summary">
                    <span className="request-summary__requested">
                      Requesting:{" "}
                      <strong className="info-strong">{requestedDays}</strong>{" "}
                      business days
                    </span>
                    <span className="request-summary__remaining">
                      • {remaining} remaining
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        <div className="formSection">
          <h3 className="sectionTitle">Reason (optional)</h3>
          <div className="formGroup">
            <textarea
              id="reason"
              name="reason"
              value={formData.reason}
              onChange={handleInputChange}
              className="formInput"
              placeholder="Provide a reason for your request"
            ></textarea>
          </div>
        </div>

        <div className="formSection">
          <h3 className="sectionTitle">Client Approval</h3>
          <p className="fieldDescription">
            Upload a screenshot or image of the client approval email (required)
          </p>
          <div className="fileUploadArea">
            <input
              type="file"
              id="client_approval"
              accept="image/*"
              onChange={handleFileChange}
              style={{ display: "none" }}
            />
            <label htmlFor="client_approval" className="fileUploadLabel">
              <Clip className="upload-icon" />
              <span>Click to upload image or drag and drop</span>
              <small>PNG, JPG, GIF up to 20MB</small>
            </label>
            {filePreview && (
              <div className="filePreview">
                <img
                  src={filePreview}
                  alt="Preview"
                  className="filePreview__image"
                />
                <button
                  type="button"
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, client_approval: null }));
                    setFilePreview(null);
                  }}
                  className="removeFileBtn"
                >
                  <X />
                </button>
              </div>
            )}
          </div>
        </div>
      </form>
    </ModalLayout>
  );
}
