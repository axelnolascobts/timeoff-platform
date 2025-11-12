import { showError, showWarning } from "../../services/alerts";
import { useState, useEffect, useCallback } from "react";
import ModalLayout from "../shared/ModalLayout";
export default function PolicyModal({
  isOpen,
  onClose,
  editingPolicy,
  countryId,
  refreshPolicies,
}) {
  const [formData, setFormData] = useState({
    name: "",
    time_off_type_id: "",
    contract_type: "",
  });

  const [timeOffTypes, setTimeOffTypes] = useState([]);
  const [ruleTypes, setRuleTypes] = useState([]);
  const [policyRules, setPolicyRules] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [countryInfo, setCountryInfo] = useState(null);
  const [existingPolicy, setExistingPolicy] = useState(null);

  // Check if a policy already exists for this contract/type combination
  const checkPolicyExists = useCallback(
    async (contractType, timeOffTypeId) => {
      if (!contractType || !timeOffTypeId || !countryId) {
        setExistingPolicy(null);
        return;
      }

      try {
        const token = localStorage.getItem("token");
        const excludePolicyId = editingPolicy?.id || "";
        const response = await fetch(
          `http://localhost:4000/policies/check/${countryId}/${contractType}/${timeOffTypeId}?excludePolicyId=${excludePolicyId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        if (response.ok) {
          const data = await response.json();
          if (data.exists) {
            setExistingPolicy(data.policy);
            if (!editingPolicy) {
              showWarning(
                `This policy type is already configured for this contract type.`
              );
            }
          } else {
            setExistingPolicy(null);
          }
        }
      } catch (error) {
        console.error("Error checking policy existence:", error);
        setExistingPolicy(null);
      }
    },
    [countryId, editingPolicy]
  );

  // Load time off types for a contract type
  const loadTimeOffTypesForContract = useCallback(async (contractType) => {
    if (!contractType) {
      setTimeOffTypes([]);
      return;
    }

    try {
      const token = localStorage.getItem("token");
      
      // First, get all time off types for this contract
      const timeOffResponse = await fetch(
        `http://localhost:4000/contract-time-off-types/contract/${contractType}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (timeOffResponse.ok) {
        const allTimeOffTypes = await timeOffResponse.json();
        
        // Then, get existing policies for this country
        const policiesResponse = await fetch(
          `http://localhost:4000/policies/country/${countryId}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        if (policiesResponse.ok) {
          const existingPolicies = await policiesResponse.json();
          
          // Filter policies by contract type and get used time off type IDs
          const usedTimeOffTypeIds = existingPolicies
            .filter(policy => 
              policy.contract_type === contractType && 
              (!editingPolicy || policy.id !== editingPolicy.id) // Exclude current editing policy
            )
            .map(policy => policy.time_off_type_id);
          
          // Filter out time off types that already have policies
          const availableTimeOffTypes = allTimeOffTypes.filter(
            type => !usedTimeOffTypeIds.includes(type.id)
          );
          
          setTimeOffTypes(availableTimeOffTypes);
        } else {
          // If can't get policies, show all time off types
          setTimeOffTypes(allTimeOffTypes);
        }
      } else {
        console.error("Failed to load time off types for contract");
        setTimeOffTypes([]);
        showError("Could not load time off types for this contract.");
      }
    } catch (error) {
      console.error("Error loading time off types:", error);
      setTimeOffTypes([]);
      showError("Error loading time off types. Please try again.");
    }
  }, [countryId, editingPolicy]);

  // Load country info
  const loadCountryInfo = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `http://localhost:4000/countries/${countryId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setCountryInfo(data);
      } else {
        showError("Could not load country information.");
      }
    } catch (error) {
      console.error("Error loading country info:", error);
      showError("Error loading country information. Please try again.");
    }
  }, [countryId]);

  // Load all time off types (used for editing)
  const loadAllTimeOffTypes = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        "http://localhost:4000/policies/time-off-types",
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setTimeOffTypes(data);
      }
    } catch (error) {
      console.error("Error loading all time off types:", error);
    }
  }, []);

  // Load rule types for selected time off type
  const loadRuleTypes = useCallback(
    async (timeOffTypeId) => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(
          `http://localhost:4000/policies/timeoff/${timeOffTypeId}/country/${countryId}/rule-types`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );

        if (response.ok) {
          const data = await response.json();
          setRuleTypes(data);

          // Initialize policy rules with default values if creating new policy
          if (!editingPolicy) {
            const initialRules = data.map((ruleType) => ({
              rule_type_id: ruleType.id,
              rule_type: ruleType.name,
              rule_value: ruleType.default_value || 0,
              rule_description: ruleType.description,
              isNew: true,
            }));
            setPolicyRules(initialRules);
          }
        }
      } catch (error) {
        console.error("Error loading rule types:", error);
      }
    },
    [editingPolicy, countryId]
  );

  // Load rules for an existing policy
  const loadPolicyRules = useCallback(async (policyId) => {
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `http://localhost:4000/policies/${policyId}/rules`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setPolicyRules(data.map((rule) => ({ ...rule, isNew: false })));
      }
    } catch (error) {
      console.error("Error loading policy rules:", error);
    }
  }, []);

  // Reset form and load data when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      loadCountryInfo();

      if (editingPolicy) {
        setFormData({
          name: editingPolicy.name || "",
          time_off_type_id: editingPolicy.time_off_type_id || "",
          contract_type: editingPolicy.contract_type || "",
        });
        setStep(1);
        // Load policy rules if editing
        if (editingPolicy.id) {
          loadPolicyRules(editingPolicy.id);
        }

        loadAllTimeOffTypes();
      } else {
        setFormData({
          name: "",
          time_off_type_id: "",
          contract_type: "",
        });
        setPolicyRules([]);
        setStep(1);
        setTimeOffTypes([]);
        setExistingPolicy(null);
      }
    }
  }, [
    isOpen,
    editingPolicy,
    countryId,
    loadAllTimeOffTypes,
    loadPolicyRules,
    loadCountryInfo,
  ]);

  // Reload time off types when contract type changes
  useEffect(() => {
    if (formData.contract_type && !editingPolicy) {
      loadTimeOffTypesForContract(formData.contract_type);
      // Clear selected time off type when contract type changes
      setFormData((prev) => ({ ...prev, time_off_type_id: "" }));
    }
  }, [formData.contract_type, editingPolicy, loadTimeOffTypesForContract]);

  // Reload rule types when time off type changes
  useEffect(() => {
    if (formData.time_off_type_id) {
      loadRuleTypes(formData.time_off_type_id);
    } else {
      setRuleTypes([]);
      setPolicyRules([]);
    }
  }, [formData.time_off_type_id, editingPolicy, loadRuleTypes]);

  // Check for existing policy when contract/type changes
  useEffect(() => {
    if (formData.contract_type && formData.time_off_type_id) {
      checkPolicyExists(formData.contract_type, formData.time_off_type_id);
    } else {
      setExistingPolicy(null);
    }
  }, [formData.contract_type, formData.time_off_type_id, checkPolicyExists]);

  const checkChanges = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value === "" ? null : value,
    }));
  };
  //update rules from change the time off
  const changeRules = (ruleId, field, value) => {
    setPolicyRules((prev) =>
      prev.map((rule) =>
        (rule.id === ruleId || rule.rule_type_id === ruleId) ? { ...rule, [field]: value } : rule
      )
    );
  };

  const policyInfoSubmit = async () => {
    if (!validatePolicyData()) return;
    // If there are no rule types available, save the policy directly
    if (ruleTypes.length === 0) {
      await rulesInfoSubmit();
      return;
    }
    setStep(2);
  };

  // Validate policy data before submit
  const validatePolicyData = () => {
    if (
      !formData.name ||
      !formData.time_off_type_id ||
      !formData.contract_type
    ) {
      showError("All fields are required.");
      return false;
    }
    return true;
  };
  //the second part of modal form (rules)
  const rulesInfoSubmit = async () => {
    if (!validatePolicyData()) return;

    setIsLoading(true);
    try {
      const token = localStorage.getItem("token");
      const policyData = {
        ...formData,
        country_id: countryId,
      };

      let response;
      let policyId;

      if (editingPolicy) {
        // Edit policy and rules
        response = await fetch(
          `http://localhost:4000/policies/${editingPolicy.id}`,
          {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(policyData),
          }
        );
        policyId = editingPolicy.id;

        for (const rule of policyRules) {
          await fetch(`http://localhost:4000/policies/rules/${rule.id}`, {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              rule_value: rule.rule_value,
            }),
          });
        }
      } else {
        // Add a new policy and rules
        response = await fetch("http://localhost:4000/policies", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(policyData),
        });
        const responseData = await response.json();
        policyId = responseData.id;

        for (const rule of policyRules) {
          await fetch("http://localhost:4000/policies/rules", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              policy_id: policyId,
              rule_type_id: rule.rule_type_id,
              rule_value: rule.rule_value,
            }),
          });
        }
      }

      if (!response.ok) {
        const errorData = await response.json();
        showError(errorData.error || "An error occurred.");
        return;
      }

      refreshPolicies();
      onClose();
    } catch (error) {
      console.error("Error submitting policy:", error);
      showError("An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  const filteredTimeOffTypes = timeOffTypes;

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={editingPolicy ? "Edit Policy" : "New Policy"}
      maxWidth="600px"
      footer={
        step === 1 ? (
          <button
            type="button"
            onClick={policyInfoSubmit}
            className="submitBtn"
            disabled={isLoading || (existingPolicy && !editingPolicy)}
          >
            {ruleTypes.length > 0
              ? "Next: Configure Rules"
              : editingPolicy
              ? "Update Policy"
              : "Create Policy"}
          </button>
        ) : (
          <button
            type="button"
            onClick={rulesInfoSubmit}
            className="submitBtn"
            disabled={isLoading}
          >
            {isLoading
              ? "Saving..."
              : editingPolicy
              ? "Update Policy"
              : "Create Policy"}
          </button>
        )
      }
    >
      <div className="modalBody">
        {step === 1 && (
          <form onSubmit={(e) => e.preventDefault()}>
            <div className="formGroup">
              <label htmlFor="contract_type">Contract Type *</label>
              <select
                id="contract_type"
                name="contract_type"
                value={formData.contract_type}
                onChange={checkChanges}
                required
                disabled={!!editingPolicy}
              >
                <option value="">Select contract type</option>
                <option value="EMPLOYEE">Employee</option>
                <option value="CONSULTANT">Consultant</option>
              </select>
              <p className="fieldHelp">
                {editingPolicy
                  ? "Contract type cannot be changed for existing policies."
                  : "Select the contract type to see available time-off types for this group."}
              </p>
            </div>

            <div className="formGroup">
              <label htmlFor="time_off_type_id">Time Off Type *</label>
              <select
                id="time_off_type_id"
                name="time_off_type_id"
                value={formData.time_off_type_id}
                onChange={checkChanges}
                required
                disabled={!!editingPolicy || !formData.contract_type}
              >
                <option value="">
                  {!!editingPolicy
                    ? "Time off type cannot be changed"
                    : !formData.contract_type
                    ? "First select a contract type"
                    : "Select time off type"}
                </option>
                {filteredTimeOffTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
              <p className="fieldHelp">
                {editingPolicy
                  ? "Time off type cannot be changed for existing policies."
                  : !formData.contract_type && (
                      "Please select a contract type first to see available time-off types."
                    )}
              </p>
            </div>

            <div className="formGroup">
              <label htmlFor="name">Policy Name *</label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={checkChanges}
                required
                placeholder="Enter policy name"
              />
            </div>
          </form>
        )}

        {step === 2 && (
          <>
            <h3>Configure Policy Rules</h3>
            {policyRules.map((rule) => (
              <div key={rule.id || rule.rule_type_id} className="formGroup narrow">
                <label htmlFor={`rule_${rule.id || rule.rule_type_id}`}>
                  {rule.rule_description}
                </label>
                <input
                  id={`rule_${rule.id || rule.rule_type_id}`}
                  type="number"
                  min="0"
                  step="1"
                  value={rule.rule_value}
                  onChange={(e) => {
                    const value = Math.max(
                      0,
                      parseInt(e.target.value) || 0
                    );
                    changeRules(rule.id || rule.rule_type_id, "rule_value", value);
                  }}
                />
              </div>
            ))}
          </>
        )}
      </div>
    </ModalLayout>
  );
}
