import { useEffect, useMemo, useState } from "react";
import ModalLayout from "../shared/ModalLayout";
import { showError, showSuccess } from "../../services/alerts";
import { Clip } from "../../assets/accessIcons";

// Local YYYY-MM-DD
function toLocalYMD(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Parse YYYY-MM-DD (local)
function parseYMD(ymd) {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isWeekday(date) {
  const d = new Date(date);
  const day = d.getDay();
  return day !== 0 && day !== 6;
}

// Change holiday date modal
export default function HolidayDateChangeModal({ isOpen, onClose, user, holiday, onSubmitted }) {
  const originalDate = useMemo(() => (holiday ? new Date(holiday.date) : null), [holiday]);
  const minDate = useMemo(() => (originalDate ? addDays(originalDate, -15) : null), [originalDate]);
  const maxDate = useMemo(() => (originalDate ? addDays(originalDate, 15) : null), [originalDate]);

  const [newDate, setNewDate] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [clientApproval, setClientApproval] = useState(null);
  const [filePreview, setFilePreview] = useState(null);

  useEffect(() => {
    if (isOpen && holiday) {
      setNewDate(toLocalYMD(originalDate));
    } else {
      setNewDate("");
      setClientApproval(null);
      setFilePreview(null);
    }
  }, [isOpen, holiday, originalDate]);

  const validate = () => {
    if (!newDate) {
      showError("Please select a date");
      return false;
    }
    const d = parseYMD(newDate);
    if (d < minDate || d > maxDate) {
      showError("Date must be within ±15 days from the original date");
      return false;
    }
    if (!isWeekday(d)) {
      showError("Holiday changes must be on a weekday");
      return false;
    }
    if (!clientApproval) {
      showError("Client approval is required");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);
    try {
    const token = localStorage.getItem("token");
    // Send FormData 
      const form = new FormData();
      form.append("user_id", user.id);
      form.append("start_date", newDate);
      form.append("end_date", newDate);
      form.append("is_holiday_request", "true");
      form.append("user_holiday_id", holiday.id);
      form.append("status", "requested");
      if (clientApproval) {
        form.append("client_approval", clientApproval);
      }
      const res = await fetch("http://localhost:4000/time-off-requests", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to submit holiday change request");
      }
      showSuccess("Holiday change request submitted");
      onSubmitted && onSubmitted();
      onClose && onClose();
    } catch (err) {
      console.error("Error submitting holiday change request:", err);
      showError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = (
    <button type="submit" form="holiday-change-form" className="submitBtn" disabled={isSubmitting}>
      {isSubmitting ? "Submitting..." : "Submit Change Request"}
    </button>
  );

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title="Change Holiday Date"
      footer={footer}
    >
      {holiday && (
        <form id="holiday-change-form" onSubmit={handleSubmit} className="modalForm">
          <div className="formSection">
            <h3 className="sectionTitle">Original</h3>
            <div className="info-box">{toLocalYMD(originalDate)}</div>
          </div>
          <div className="formSection">
            <h3 className="sectionTitle">New Date (±15 days)</h3>
            <div className="formField">
              <label htmlFor="new_date">Date</label>
              <input
                id="new_date"
                type="date"
                className="formInput"
                value={newDate}
                min={toLocalYMD(minDate)}
                max={toLocalYMD(maxDate)}
                onChange={(e) => {
                  const next = e.target.value;
                  const d = parseYMD(next);
                  if (d && !isWeekday(d)) {
                    showError("Weekends are not allowed. Please choose a weekday.");
                    return; 
                  }
                  setNewDate(next);
                }}
                required
              />
              <small className="helperText">
                Must be a weekday between {toLocalYMD(minDate)} and {toLocalYMD(maxDate)}
              </small>
            </div>
          </div>
          <div className="formSection">
            <h3 className="sectionTitle">Client Approval</h3>
            <p className="fieldDescription">Upload a screenshot or image of client approval email</p>
            <div className="fileUploadArea">
              <input
                type="file"
                id="client_approval_holiday"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (!file.type.startsWith("image/")) {
                    showError("Please select an image file");
                    return;
                  }
                  if (file.size > 20 * 1024 * 1024) {
                    showError("File size must be less than 20MB");
                    return;
                  }
                  setClientApproval(file);
                  const reader = new FileReader();
                  reader.onload = (ev) => setFilePreview(ev.target.result);
                  reader.readAsDataURL(file);
                }}
                className="hiddenInput"
              />
              <label htmlFor="client_approval_holiday" className="fileUploadLabel">
                <Clip className="upload-icon" />
                <span>Click to upload image or drag and drop</span>
                <small>PNG, JPG, GIF up to 20MB</small>
              </label>
              {filePreview && (
                <div className="filePreview">
                  <img src={filePreview} alt="Preview" className="filePreview__image" />
                  <button
                    type="button"
                    onClick={() => {
                      setClientApproval(null);
                      setFilePreview(null);
                    }}
                    className="removeFileBtn"
                  >
                    X
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
      )}
    </ModalLayout>
  );
}
