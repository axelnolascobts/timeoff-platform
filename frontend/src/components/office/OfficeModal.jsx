import { useState, useEffect } from "react";
import ModalLayout from "../shared/ModalLayout";
import { showSuccess, showError } from "../../services/alerts";

export default function OfficeModal({
  isOpen,
  onClose,
  countries,
  editingOffice,
  refreshOffices,
}) {
  const [officeName, setOfficeName] = useState("");
  const [formCountry, setFormCountry] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [startDate, setStartDate] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const resetForm = () => {
    setOfficeName("");
    setFormCountry("");
    setEmail("");
    setPassword("");
    setStartDate("");
  };

  useEffect(() => {
    if (isOpen) {
      //if edit the office get the date correctly
      if (editingOffice) {
        setOfficeName(editingOffice.name || "");
        setFormCountry(editingOffice.country_id || "");
        setEmail(editingOffice.user?.email || "");
        setPassword("");
        // Format
        const basicDate = editingOffice.user?.start_date;
        if (basicDate && basicDate !== "null" && basicDate !== "") {
          try {
            const formattedDate = new Date(basicDate)
              .toISOString()
              .split("T")[0];
            setStartDate(formattedDate);
          } catch (error) {
            console.error("Error formatting date:", error);
            setStartDate("");
          }
        } else {
          setStartDate("");
        }
      } else {
        resetForm();
      }
    } else {
      resetForm();
    }
  }, [isOpen, editingOffice]);

  const sendForm = async (e) => {
    e.preventDefault();

    // Validations
    if (!officeName || !officeName.trim()) {
      showError("Please enter the office name.");
      return;
    }
    if (officeName.trim().length < 2) {
      showError("The office name must be at least 2 characters long.");
      return;
    }

    if (!formCountry) {
      showError("Please select the country for this office.");
      return;
    }

    if (!email || !email.trim()) {
      showError("Please enter the email address for the office user.");
      return;
    }
    // email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      showError(
        "The email address format is invalid. Please check and try again."
      );
      return;
    }

    if (!startDate) {
      showError("Please select the start date of the office.");
      return;
    }

    if (!editingOffice) {
      if (!password || password.trim().length < 6) {
        showError(
          "Please enter a password with at least 6 characters for the new office."
        );
        return;
      }
    } else {
      if (password && password.trim().length < 6) {
        showError(
          "If you want to change the password, it must have at least 6 characters."
        );
        return;
      }
    }

    setIsLoading(true);

    const userData = {
      first_name: officeName,
      last_name: "",
      email,
      start_date: startDate,
      role: "office",
      country_id: formCountry,
    };
    //offices doesnt use temp password
    if (!editingOffice) {
      userData.is_temp_password = false;
    }

    if (password) userData.password = password;

    const formData = {
      name: officeName,
      country_id: formCountry,
      user: userData,
    };

    try {
      const token = localStorage.getItem("token");
      let res;
      //if edit send put request
      if (editingOffice) {
        res = await fetch(`http://localhost:4000/offices/${editingOffice.id}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(formData),
        });
      } else {
        //validations to create office
        if (!password) {
          showError("Password is required when creating a new office");
          setIsLoading(false);
          return;
        }
        res = await fetch("http://localhost:4000/offices", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(formData),
        });
      }

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Error saving office");
      }

      showSuccess(editingOffice ? "Office updated!" : "Office created!");
      if (refreshOffices) refreshOffices();
      setTimeout(() => onClose(), 1);
    } catch (err) {
      console.error("Error adding office info:", err);
      showError("Error adding/updating info. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={editingOffice ? "Edit Office" : "New Office"}
      footer={
        <button
          type="submit"
          form="officeForm"
          className="submitBtn"
          disabled={isLoading}
        >
          {isLoading ? "Saving..." : "Save"}
        </button>
      }
    >
      <form id="officeForm" onSubmit={sendForm} className="formContainer">
        <div className="formGroup">
          <label>Office Name</label>
          <input
            type="text"
            value={officeName}
            onChange={(e) => setOfficeName(e.target.value)}
            required
            minLength={2}
            placeholder="Office Name"
          />
        </div>

        <div className="formGroup">
          <label>Country</label>
          <select
            value={formCountry}
            onChange={(e) => setFormCountry(e.target.value)}
            required
          >
            <option value="" disabled>
              Select Country
            </option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="formGroup">
          <label>User Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="office@example.com"
          />
        </div>

        <div className="formGroup">
          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            placeholder={
              editingOffice
                ? "Leave empty to keep current password (min 6 characters if changing)"
                : "Enter a password (minimum 6 characters)"
            }
            required={!editingOffice}
          />
        </div>

        <div className="formGroup">
          <label>Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            required
            max={new Date().toISOString().split("T")[0]}
            min={
              new Date(new Date().setFullYear(new Date().getFullYear() - 20))
                .toISOString()
                .split("T")[0]
            }
          />
        </div>
      </form>
    </ModalLayout>
  );
}
