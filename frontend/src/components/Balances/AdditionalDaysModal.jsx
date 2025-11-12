import { useState } from "react";
import { showSuccess, showError } from "../../services/alerts";
import ModalLayout from "../shared/ModalLayout";

export default function AdditionalDaysModal({
  isOpen,
  onClose,
  userId,
  onBalanceUpdated,
}) {
  // Form type is always "Additional Days"
  const ADDITIONAL_DAYS_TYPE_ID = "66e9f990-28ec-4834-9996-b6f8f0414597";

  const [formData, setFormData] = useState({
    days: "",
  });
  const [isLoading, setIsLoading] = useState(false);

  const inputValidations = (e) => {
    const { name, value } = e.target;

    if (name === "days") {
      if (
        value === "" ||
        (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 30)
      ) {
        setFormData((prev) => ({
          ...prev,
          [name]: value,
        }));
      }
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
  };

  // Keyboard up/down to increment/decrement
  const keyboardChanges = (e) => {
    if (e.target.name === "days") {
      let currentValue = Number(formData.days) || 0;
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const newValue = Math.min(30, currentValue + 1);
        setFormData((prev) => ({
          ...prev,
          days: newValue.toString(),
        }));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const newValue = Math.max(1, currentValue - 1);
        setFormData((prev) => ({
          ...prev,
          days: newValue.toString(),
        }));
      }
    }
  };

  // Submit form
  const sendForm = async (e) => {
    e.preventDefault();

    // Validations
    const days = formData.days;
    if (!days) {
      showError("Please enter the number of days");
      return;
    }
    const daysNum = Number(days);
    if (!Number.isInteger(daysNum)) {
      showError("Days must be a whole number");
      return;
    }

    if (daysNum < 1 || daysNum > 30) {
      showError("Days must be between 1 and 30");
      return;
    }

    setIsLoading(true);

    try {
      const token = localStorage.getItem("token");

      const requestData = {
        user_id: userId,
        time_off_type_id: ADDITIONAL_DAYS_TYPE_ID,
        days: daysNum,
      };
      // Call API
      const response = await fetch(
        "http://localhost:4000/balances/additional-days",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestData),
        }
      );

      if (response.ok) {
        showSuccess("Additional days added successfully");
        onBalanceUpdated();
        closeModal();
      } else {
        const errorData = await response.json();
        showError(errorData.message || "Failed to add additional days");
      }
    } catch (error) {
      console.error("Error adding additional days:", error);
      showError("Error adding additional days");
    } finally {
      setIsLoading(false);
    }
  };

  // Reset form and close modal
  const closeModal = () => {
    setFormData({
      days: "",
    });
    onClose();
  };

  if (!isOpen) return null;

  // Footer for ModalLayout
  const footer = (
    <button
      type="submit"
      className="submitBtn"
      onClick={sendForm}
      disabled={isLoading}
    >
      {isLoading ? "Adding..." : "Add Days"}
    </button>
  );

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={closeModal}
      title="Add Additional Days"
      footer={footer}
    >
      <form onSubmit={sendForm}>
        <div className="formContainer">
          <p className="modalDescription">
            Grant additional time-off days to the user. These will be added as
            "Additional Days".
          </p>
          <div className="formGroup">
            <label>Additional Days *</label>
            <input
              type="number"
              name="days"
              step="1"
              min="1"
              max="30"
              value={formData.days}
              onChange={inputValidations}
              onKeyDown={keyboardChanges}
              placeholder="Enter number of days (max 30)"
              required
              disabled={isLoading}
            />
          </div>
        </div>
      </form>
    </ModalLayout>
  );
}
