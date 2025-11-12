import { useState, useEffect } from "react";
import { showSuccess, showError, showWarning } from "../../services/alerts";
import ModalLayout from "../shared/ModalLayout.jsx";
// HolidayModal: Modal for creating/editing holidays
export default function HolidayModal({
  isOpen,
  onClose,
  editingHoliday,
  countryId,
  countryName,
  refreshHolidays,
}) {
  const [formData, setFormData] = useState({
    name: "",
    date: "",
    is_recurring: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [existingHoliday, setExistingHoliday] = useState(null);

  //get info in modal if is editing
  useEffect(() => {
    if (editingHoliday) {
      let formattedDate = "";
      if (editingHoliday.date) {
        const date = new Date(editingHoliday.date);
        if (!isNaN(date.getTime())) {
          formattedDate = date.toISOString().split('T')[0];
        }
      }
      
      setFormData({
        name: editingHoliday.name || "",
        date: formattedDate,
        is_recurring: editingHoliday.is_recurring ?? true,
      });
    } else {
      setFormData({
        name: "",
        date: "",
        is_recurring: true,
      });
    }
  }, [editingHoliday]);

  // Check if holiday already exists for the selected date
  const checkHolidayExists = async (date) => {
    if (!date || !countryId) {
      setExistingHoliday(null);
      return;
    }

    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `http://localhost:4000/holidays/country/${countryId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.ok) {
        const holidays = await response.json();
        
        const selectedDate = new Date(date + 'T00:00:00'); // Ensure local timezone
        
        // Check if any existing holiday matches this date
        const conflictingHoliday = holidays.find(holiday => {
          // Skip if it's the same holiday being edited
          if (editingHoliday && holiday.id === editingHoliday.id) {
            return false;
          }

          // Parse holiday date properly
          let holidayDate;
          const rawDate = holiday.display_date || holiday.date;
          
          if (rawDate) {
            // Handle different date formats
            if (rawDate.includes('T')) {
              holidayDate = new Date(rawDate);
            } else {
              holidayDate = new Date(rawDate + 'T00:00:00');
            }
          }
          
          // Skip if date is invalid
          if (!holidayDate || isNaN(holidayDate.getTime())) {
            return false;
          }
          
          if (holiday.is_recurring) {
            const monthMatch = selectedDate.getMonth() === holidayDate.getMonth();
            const dayMatch = selectedDate.getDate() === holidayDate.getDate();
            return monthMatch && dayMatch;
          } else {
            const yearMatch = selectedDate.getFullYear() === holidayDate.getFullYear();
            const monthMatch = selectedDate.getMonth() === holidayDate.getMonth();
            const dayMatch = selectedDate.getDate() === holidayDate.getDate();
            return yearMatch && monthMatch && dayMatch;
          }
        });

        if (conflictingHoliday) {
          setExistingHoliday(conflictingHoliday);
          if (!editingHoliday) {
            showWarning(
              `A holiday "${conflictingHoliday.name}" already exists on this date.`
            );
          }
        } else {
          setExistingHoliday(null);
        }
      }
    } catch (error) {
      console.error("Error checking holiday existence:", error);
      setExistingHoliday(null);
    }
  };

  // Check for existing holiday when date changes
  useEffect(() => {
    if (formData.date) {
      checkHolidayExists(formData.date);
    } else {
      setExistingHoliday(null);
    }
  }, [formData.date, countryId, editingHoliday]);

  // Submit form
  const sendForm = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.date) {
      showError("Name and date are required");
      return;
    }

    // Check for existing holiday conflict
    if (existingHoliday && !editingHoliday) {
      showError(`Cannot create holiday. "${existingHoliday.name}" already exists on this date.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem("token");
      const url = editingHoliday
        ? `http://localhost:4000/holidays/${editingHoliday.id}`
        : `http://localhost:4000/holidays`;
      const method = editingHoliday ? "PUT" : "POST";
      const payload = {
        ...formData,
        country_id: countryId,
      };
      const response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      if (response.ok) {
        showSuccess(
          editingHoliday
            ? "Holiday updated successfully"
            : "Holiday created successfully"
        );
        refreshHolidays();
        onClose();
      } else {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to save holiday");
      }
    } catch (error) {
      console.error("Error saving holiday:", error);
      showError(error.message || "Error saving holiday");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={`${editingHoliday ? "Edit Holiday" : "Add Holiday"} - ${countryName}`}
      footer={
        <button
          type="submit"
          className="submitBtn"
          form="holidayForm"
          disabled={isSubmitting || (existingHoliday && !editingHoliday)}
          onClick={sendForm}
        >
          {isSubmitting ? "Saving..." : editingHoliday ? "Update" : "Create"}
        </button>
      }
    >
      <form id="holidayForm" onSubmit={sendForm}>
        <div className="formGroup">
          <label>Holiday Name *</label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, name: e.target.value }))
            }
            placeholder="e.g., New Year's Day, Christmas"
            required
          />
        </div>
        <div className="formGroup">
          <label>Date *</label>
          <input
            type="date"
            value={formData.date}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, date: e.target.value }))
            }
            required
          />
        </div>
        <div className="formGroup">
          <label>
            <input
              type="checkbox"
              checked={formData.is_recurring}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  is_recurring: e.target.checked,
                }))
              }
            />
            Recurring (repeats every year)
          </label>
        </div>
      </form>
    </ModalLayout>
  );
}
