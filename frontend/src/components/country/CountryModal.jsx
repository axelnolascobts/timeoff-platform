import { useState, useEffect } from "react";
import ModalLayout from "../shared/ModalLayout";
import { getCountries } from "../../services/api";
import { showSuccess, showError } from "../../services/alerts";

export default function CountryModal({
  isOpen,
  onClose,
  editingCountry,
  refreshCountries,
}) {
  //Init values
  const [name, setName] = useState("");
  const [yearType, setYearType] = useState("CALENDAR");
  const [availableCountries, setAvailableCountries] = useState([]);
  //clean the form
  const resetForm = () => {
    setName("");
    setYearType("CALENDAR");
  };

  // get information to form if is editing or creating a country
  useEffect(() => {
    if (isOpen) {
      if (editingCountry) {
        setName(editingCountry.name || "");
        setYearType(editingCountry.year_type || "CALENDAR");
      } else {
        resetForm();
      }
    } else {
      resetForm();
    }
  }, [isOpen, editingCountry]);
  //load the countries
  useEffect(() => {
    async function fetchAvailableCountries() {
      try {
        // get the countries that exists
        const dbCountries = await getCountries();

        if (!Array.isArray(dbCountries)) {
          console.error("Invalid countries data received:", dbCountries);
          return;
        }

        const dbNames = dbCountries.map((c) => c.name.toLowerCase());

        // Fetch external countries (names only)
        const resAPI = await fetch(
          "https://restcountries.com/v3.1/all?fields=name"
        );
        if (!resAPI.ok) console.error("Failed to fetch countries.");

        const apiCountries = await resAPI.json();

        // Filter out countries that already exist in db
        const filtered = apiCountries
          .map((c) => c.name.common)
          .filter((name) => !dbNames.includes(name.toLowerCase()))
          .sort();

        setAvailableCountries(filtered);
      } catch (err) {
        console.error("Error fetching countries:", err);
        showError("Failed to load available countries");
      }
    }
    //load the countries
    fetchAvailableCountries();
  }, []);

  // submit form edit or create
  const sendForm = async (e) => {
    e.preventDefault();

    //Validations
    if (!name || !name.trim()) {
      showError("Please select a country");
      return;
    }

    if (!yearType) {
      showError("Please select a year type");
      return;
    }

    const countryData = { name, year_type: yearType };

    try {
      const token = localStorage.getItem("token");
      let res;
      //if is editing request to put
      if (editingCountry) {
        res = await fetch(
          `http://localhost:4000/countries/${editingCountry.id}`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(countryData),
          }
        );
      } else {
        //creating a post request
        res = await fetch("http://localhost:4000/countries", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(countryData),
        });
      }

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Error saving country");
      }
//close modal update info an show alert
      showSuccess(editingCountry ? "Country updated!" : "Country created!");
      if (refreshCountries) refreshCountries();
      onClose();
    } catch (err) {
      console.error("Error adding country info:", err);
      showError("Error adding/updating info. Please try again.");
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={editingCountry ? "Edit Country" : "New Country"}
      footer={
        <div className="formActions">
          <button type="submit" form="countryForm" className="submitBtn">
            Save
          </button>
        </div>
      }
    >
      <form id="countryForm" onSubmit={sendForm} className="formContainer">
        <div className="formGroup">
          <label>Country Name</label>
          <select
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled={editingCountry}
          >
            <option value="" disabled>
              Select Country
            </option>
            {editingCountry ? (
              <option value={editingCountry.name}>{editingCountry.name}</option>
            ) : (
              availableCountries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="formGroup">
          <label>Year Type</label>
          <select
            value={yearType}
            onChange={(e) => setYearType(e.target.value)}
            required
          >
            <option value="CALENDAR">Calendar Year</option>
            <option value="ANNIVERSARY">Anniversary Year</option>
          </select>
        </div>
      </form>
    </ModalLayout>
  );
}
