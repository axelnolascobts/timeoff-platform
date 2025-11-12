import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Search,
  Plus,
  Edit,
  Delete,
  ArrowLeft,
  LoaderIcon,
} from "../../assets/accessIcons";
import {
  showSuccess,
  showError,
  showDeleteConfirm,
} from "../../services/alerts";
import HolidayModal from "./HolidayModal";
import Pagination from "../shared/Pagination";

export default function CountryHolidays({ countryId, countryName, onBack }) {
  const [search, setSearch] = useState("");
  const [holidays, setHolidays] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  // Fetch holidays for country
  const fetchHolidays = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      // Get token
      const token = localStorage.getItem("token");
      if (!token) {
        console.error("No auth token found");
        return;
      }
      // Fetch holidays with year filter
      const url = `http://localhost:4000/holidays/country/${countryId}?year=${selectedYear}`;
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      if (!response.ok) {
        console.error("Failed to fetch holidays.");
      }
      const holidaysData = await response.json();
      setHolidays(Array.isArray(holidaysData) ? holidaysData : []);
    } catch (err) {
      setError(err);
      console.error("Error fetching holidays:", err);
      setHolidays([]);
      showError("Failed to load holidays");
    } finally {
      setIsLoading(false);
    }
  }, [countryId, selectedYear]);

  // Initial fetch
  useEffect(() => {
    fetchHolidays();
  }, [fetchHolidays]);

  // Filter holidays by search
  const filteredHolidays = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return holidays;
    return holidays.filter((holiday) => {
      const matchName = holiday.name?.toLowerCase().includes(term);
      const matchDesc = holiday.description?.toLowerCase().includes(term);
      return matchName || matchDesc;
    });
  }, [holidays, search]);

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const getMonthName = (month) => {
    const months = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    return months[month - 1];
  };

  // Pagination over holidays
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalHolidays = filteredHolidays.length;
  const paginatedHolidays = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredHolidays.slice(start, start + pageSize);
  }, [filteredHolidays, page]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  // Group by month using display_date or date (on current page)
  const holidaysByMonth = useMemo(() => {
    return paginatedHolidays.reduce((acc, holiday) => {
      const baseDate = holiday.display_date || holiday.date;
      const d = new Date(baseDate);
      const month = d.getMonth() + 1;
      if (!acc[month]) acc[month] = [];
      acc[month].push(holiday);
      return acc;
    }, {});
  }, [paginatedHolidays]);

  // Reload holidays
  const refreshHolidays = () => {
    fetchHolidays();
  };

  // Add holiday modal
  const addHoliday = () => {
    setEditingHoliday(null);
    setShowModal(true);
  };

  // Edit holiday modal
  const updateHoliday = (holiday) => {
    setEditingHoliday(holiday);
    setShowModal(true);
  };

  // Delete holiday
  const deleteHoliday = async (holidayId) => {
    const confirmed = await showDeleteConfirm("holiday");
    if (!confirmed) return;
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `http://localhost:4000/holidays/${holidayId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      if (!response.ok) {
        console.error(
          "Error deleting holiday: Unexpected response from server."
        );
      }
      refreshHolidays();
      showSuccess("Holiday deleted successfully");
      setShowModal(false);
      setEditingHoliday(null);
    } catch (error) {
      console.error("Error deleting holiday:", error);
      showError("Error deleting holiday. Please try again.");
    }
  };

  // Close modal
  const handleModalClose = () => {
    setShowModal(false);
    setEditingHoliday(null);
  };

  // Render
  if (isLoading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading holidays...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <div className="pageHeader">
        <button
          className="userAccessBtn backButton"
          onClick={onBack}
          title="Back to Countries"
        >
          <ArrowLeft />
        </button>
        <div className="headerInfo">
          <h2 className="pageTitle">
            Holidays {countryName && `- ${countryName}`}
          </h2>
        </div>
      </div>

      <section className="functionsBar">
        <div className="searchContainer">
          <input
            type="text"
            placeholder="Search holidays..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>
        <div className="filterContainer">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value))}
            className="yearFilter"
          >
            {Array.from({ length: 10 }, (_, i) => {
              const year = new Date().getFullYear() + i;
              return (
                <option key={year} value={year}>
                  {year}
                </option>
              );
            })}
          </select>
        </div>
        <button className="newUserBtn" onClick={addHoliday}>
          <Plus /> Add Holiday
        </button>
      </section>

      {error && (
        <div className="empty-state">
          <h3>Could not load holidays</h3>
          <p>
            There was a problem loading the holidays list. Please try again
            later.
          </p>
        </div>
      )}

      <section className="listResults">
        {filteredHolidays.length > 0 ? (
          <>
            <div className="listResultsContainer">
              <div className="listGrid">
                {Object.keys(holidaysByMonth)
                .sort((a, b) => parseInt(a) - parseInt(b))
                .map((month) => (
                  <div key={month} className="monthSection">
                    <h3 className="monthTitle">
                      {getMonthName(parseInt(month))}
                    </h3>
                    {holidaysByMonth[month].map((holiday) => {
                      const baseDate = holiday.display_date || holiday.date;
                      const d = new Date(baseDate);
                      return (
                        <div key={holiday.id} className="userCard countryCard">
                          <div className="holidayDate">
                            <span className="dayNumber">{d.getDate()}</span>
                            <span className="dayName">
                              {d.toLocaleDateString("en-US", {
                                weekday: "short",
                              })}
                            </span>
                          </div>
                          <div className="userInfo">
                            <h4 className="holidayName">{holiday.name}</h4>
                            <p className="holidayFullDate">
                              {formatDate(baseDate)}
                            </p>
                            {holiday.description && (
                              <p className="holidayDescription">
                                {holiday.description}
                              </p>
                            )}
                          </div>
                          <div className="userBtns">
                            <button
                              className="userAccessBtn"
                              onClick={() => updateHoliday(holiday)}
                              title="Edit Holiday"
                            >
                              <Edit />
                            </button>
                            <button
                              className="userAccessBtn deleteBtn"
                              onClick={() => deleteHoliday(holiday.id)}
                              title="Delete Holiday"
                            >
                              <Delete />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalHolidays}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No holidays found</h3>
            <p>
              {search
                ? "No holidays match your search criteria. Try adjusting your search."
                : "No holidays have been created for this country yet. Click 'Add Holiday' to add the first holiday."}
            </p>
          </div>
        )}
      </section>

      {showModal && (
        <HolidayModal
          isOpen={showModal}
          onClose={handleModalClose}
          editingHoliday={editingHoliday}
          countryId={countryId}
          countryName={countryName}
          refreshHolidays={refreshHolidays}
        />
      )}
    </div>
  );
}
