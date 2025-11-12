import { useState, useEffect, useCallback } from "react";
import ModalLayout from "../shared/ModalLayout";
import { Inactivate } from "../../assets/accessIcons";
import {
  getCountries,
  getOfficesByCountry,
  createUser,
  updateUser,
  deleteUser,
} from "../../services/api";
import { showSuccess, showError, showConfirm } from "../../services/alerts";

export default function UserModal({
  isOpen,
  onClose,
  countries,
  editingUser,
  refreshUsers,
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formCountry, setFormCountry] = useState("");
  const [formOffice, setFormOffice] = useState("");
  const [formOffices, setFormOffices] = useState([]);
  const [internalCountries, setInternalCountries] = useState([]);
  const [startDate, setStartDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [birthDate, setBirthDate] = useState("");
  const [contractType, setContractType] = useState("EMPLOYEE");

  const resetForm = () => {
    // Get logged-in user
    const loggedUser = JSON.parse(localStorage.getItem("user") || "{}");

    setFirstName("");
    setLastName("");
    setEmail("");
    setPassword("");
    setBirthDate("");
    setContractType("EMPLOYEE");

    // Prefill for non-admins; admins select freely
    if (loggedUser.role_name === "admin") {
      setFormCountry("");
      setFormOffice("");
    } else {
      setFormCountry(
        loggedUser.country_id ? String(loggedUser.country_id) : ""
      );
      setFormOffice(loggedUser.office_id ? String(loggedUser.office_id) : "");
    }

    setStartDate(new Date().toISOString().split("T")[0]);
  };

  useEffect(() => {
    // Load countries if not provided
    if (isOpen && (!countries || countries.length === 0)) {
      const loadCountries = async () => {
        try {
          const data = await getCountries();
          const countriesArray = Array.isArray(data) ? data : [];
          setInternalCountries(countriesArray);
        } catch (err) {
          console.error("Error loading countries in UserModal:", err);
          setInternalCountries([]);
        }
      };
      loadCountries();
    }

    if (isOpen) {
      if (editingUser) {
        setFirstName(
          editingUser.first_name ? String(editingUser.first_name) : ""
        );
        setLastName(editingUser.last_name ? String(editingUser.last_name) : "");
        setEmail(editingUser.email ? String(editingUser.email) : "");
        setPassword("");
        setFormCountry(
          editingUser.country_id ? String(editingUser.country_id) : ""
        );
        setFormOffice(
          editingUser.office_id ? String(editingUser.office_id) : ""
        );
        setContractType(
          editingUser.contract_type
            ? String(editingUser.contract_type)
            : "EMPLOYEE"
        );
        setStartDate(
          editingUser.start_date
            ? new Date(editingUser.start_date).toISOString().split("T")[0]
            : new Date().toISOString().split("T")[0]
        );
        setBirthDate(
          editingUser.birth_date
            ? new Date(editingUser.birth_date).toISOString().split("T")[0]
            : ""
        );
      } else {
        resetForm();
      }
    } else {
      resetForm();
    }
  }, [isOpen, editingUser, countries]);

  // Load offices when country changes
  const fetchOffices = useCallback(async () => {
    if (formCountry) {
      try {
        const data = await getOfficesByCountry(formCountry);
        const officesArray = Array.isArray(data) ? data : [];
        setFormOffices(officesArray);
      } catch (err) {
        console.error("Error fetching offices:", err);
        setFormOffices([]);
        showError("Error fetching offices");
      }
    } else {
      setFormOffices([]);
    }
  }, [formCountry]);

  useEffect(() => {
    fetchOffices();
  }, [fetchOffices]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Frontend validation
    if (!firstName.trim() || firstName.length < 2) {
      showError("First name must be at least 2 characters long");
      return;
    }

    if (!lastName.trim() || lastName.length < 2) {
      showError("Last name must be at least 2 characters long");
      return;
    }

    if (!email.trim()) {
      showError("Email is required");
      return;
    }

    // Email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      showError("Please enter a valid email address");
      return;
    }

    if (!formCountry) {
      showError("Please select a country");
      return;
    }

    if (!formOffice) {
      showError("Please select an office");
      return;
    }

    if (!startDate && !editingUser) {
      showError("Start date is required");
      return;
    }

    if (!birthDate && !editingUser) {
      showError("Birth date is required");
      return;
    }

    // Password rules (new users or provided)
    if (!editingUser && !password) {
      showError("Password is required for new users");
      return;
    }

    if (password && password.length < 6) {
      showError("Password must be at least 6 characters long");
      return;
    }

    const formData = {
      first_name: firstName,
      last_name: lastName,
      email,
      country_id: formCountry,
      office_id: formOffice,
      contract_type: contractType,
      is_temp_password: true,
    };

    // Only set start_date and birth_date when creating
    if (!editingUser) {
      formData.start_date = startDate;
      formData.birth_date = birthDate;
    }

    if (password) formData.password = password;

    // Debug
    if (!editingUser) console.log("Creating user:", formData);
    else console.log("Updating user:", formData);

    try {
      if (editingUser) {
        await updateUser(editingUser.id, formData);
      } else {
        await createUser(formData);
      }

      showSuccess(editingUser ? "User updated!" : "User created!");

      if (refreshUsers) refreshUsers();

      setTimeout(() => onClose(), 1);
    } catch (err) {
      console.error("❌ Error creating/updating user:", err);
      console.error("Data that failed:", formData);
      showError(err.message);
    }
  };

  const handleDelete = async () => {
    if (!editingUser) return;

    const confirmed = await showConfirm({
      title: "Delete Employee",
      text: `Are you sure you want to permanently delete ${editingUser.first_name}? This action cannot be undone.`,
      confirmButtonText: "Delete",
      confirmButtonColor: "#808080",
      icon: "warning",
    });
    if (!confirmed) return;

    try {
      await deleteUser(editingUser.id);

      showSuccess("User deleted successfully!");
      if (refreshUsers) refreshUsers();

      onClose();
    } catch (err) {
      showError(err.message);
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={editingUser ? "Edit Employee" : "New Employee"}
      footer={
        <div className="formActions">
          {editingUser && (
            <button type="button" className="deleteBtn" onClick={handleDelete}>
              <Inactivate /> Delete Employee
            </button>
          )}
          <button type="submit" form="userForm" className="submitBtn">
            Save
          </button>
        </div>
      }
    >
      <form id="userForm" onSubmit={handleSubmit} className="formContainer">
        <div className="formRow">
          <div className="formGroup">
            <label>First Name</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              minLength={2}
              placeholder="John"
            />
          </div>
          <div className="formGroup">
            <label>Last Name</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
              minLength={2}
              placeholder="Doe"
            />
          </div>
        </div>

        <div className="formRow">
          <div className="formGroup">
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="example@email.com"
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
                editingUser
                  ? "Leave empty to keep current password"
                  : "Minimum 6 characters"
              }
            />
          </div>
        </div>

        <div className="formRow">
          <div className="formGroup">
            <label>Country</label>
            {(() => {
              const loggedUser = JSON.parse(
                localStorage.getItem("user") || "{}"
              );
              const isAdmin = loggedUser.role_name === "admin";

              if (isAdmin || editingUser) {
                return (
                  <select
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select Country
                    </option>
                    {(countries && countries.length > 0
                      ? countries
                      : internalCountries
                    ).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                );
              } else {
                const availableCountries =
                  countries && countries.length > 0
                    ? countries
                    : internalCountries;
                const country = availableCountries.find(
                  (c) => c.id === loggedUser.country_id
                );
                return (
                  <input
                    type="text"
                    value={country ? country.name : "Loading..."}
                    disabled
                    style={{
                      backgroundColor: "#f5f5f5",
                      cursor: "not-allowed",
                    }}
                  />
                );
              }
            })()}
          </div>

          <div className="formGroup">
            <label>Office</label>
            {(() => {
              const loggedUser = JSON.parse(
                localStorage.getItem("user") || "{}"
              );
              const isAdmin = loggedUser.role_name === "admin";
              if (isAdmin || editingUser) {
                return (
                  <select
                    value={formOffice}
                    onChange={(e) => setFormOffice(e.target.value)}
                    required
                    disabled={!formCountry}
                  >
                    <option value="" disabled>
                      Select Office
                    </option>
                    {Array.isArray(formOffices) &&
                      formOffices.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                );
              } else {
                const office = formOffices.find((o) => o.id === formOffice);
                return (
                  <input
                    type="text"
                    value={office ? office.name : "Loading..."}
                    disabled
                    style={{
                      backgroundColor: "#f5f5f5",
                      cursor: "not-allowed",
                    }}
                  />
                );
              }
            })()}
          </div>
        </div>

        <div className="formGroup">
          <label>Contract Type</label>
          <select
            value={contractType}
            onChange={(e) => setContractType(e.target.value)}
            required
          >
            <option value="EMPLOYEE">Employee</option>
            <option value="CONSULTANT">Consultant</option>
          </select>
        </div>

        {!editingUser && (
          <div className="formRow">
            <div className="formGroup">
              <label>Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                max={new Date().toISOString().split("T")[0]}
                min={
                  new Date(
                    new Date().setFullYear(new Date().getFullYear() - 20)
                  )
                    .toISOString()
                    .split("T")[0]
                }
              />
            </div>
            <div className="formGroup">
              <label>Birth Date</label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                required
                max={new Date().toISOString().split("T")[0]}
                min={
                  new Date(
                    new Date().setFullYear(new Date().getFullYear() - 80)
                  )
                    .toISOString()
                    .split("T")[0]
                }
              />
            </div>
          </div>
        )}
      </form>
    </ModalLayout>
  );
}
