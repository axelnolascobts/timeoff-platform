import { useState, useEffect, useCallback, useMemo, Suspense, lazy } from "react";
import { showError } from "../../services/alerts";
import { LoaderIcon, Edit, Search } from "../../assets/accessIcons";
import GlobalLoader from "../shared/GlobalLoader";
const HolidayDateChangeModal = lazy(() => import("./HolidayDateChangeModal"));
import Pagination from "../shared/Pagination";

// User holidays list with change-date modal
export default function UserHolidays({ user }) {
  const [holidays, setHolidays] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [requestsByHoliday, setRequestsByHoliday] = useState({});

  // Local-midnight dates
  const parseLocalDate = (value) => {
    if (!value) return null;
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split("-").map(Number);
      return new Date(y, m - 1, d, 0, 0, 0, 0);
    }
    const d = new Date(value);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  // Prefer display_date (server-computed for recurring), fallback to original date
  const getEffectiveDateString = (h) => h?.display_date || h?.date;

  // Load holidays
  const loadHolidays = useCallback(async () => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
  `http://localhost:4000/user-holidays/user/${user.id}?year=${selectedYear}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (response.ok) {
        const holidayData = await response.json();
        setHolidays(holidayData || []);
      } else {
        showError("Error loading holidays");
      }
    } catch (error) {
      console.error("Error loading holidays:", error);
      showError("Error loading holidays: " + error.message);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, selectedYear]);

  // Load latest change requests per holiday
  const loadHolidayRequests = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        `http://localhost:4000/time-off-requests/user/${user.id}/holiday-latest`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      if (!res.ok) return;
      const latest = await res.json();
      const map = latest.reduce((acc, r) => {
        if (r && r.user_holiday_id) acc[r.user_holiday_id] = r;
        return acc;
      }, {});
      setRequestsByHoliday(map);
    } catch (error) {
      console.error("Error loading :", error);
      showError("Error loading info: " + error.message);
    }
  }, [user?.id]);

  useEffect(() => {
    const run = async () => {
      if (user?.id) {
        await Promise.all([loadHolidays(), loadHolidayRequests()]);
      }
    };
    run();
  }, [user, selectedYear, loadHolidays, loadHolidayRequests]);

  // Filter by search (name/description)
  const filteredHolidays = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return holidays;
    return holidays.filter((h) => {
      const name = (h.name || "").toLowerCase();
      const desc = (h.description || "").toLowerCase();
      return name.includes(term) || desc.includes(term);
    });
  }, [holidays, search]);

  const formatDate = (dateString) => {
    const date = parseLocalDate(dateString);
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatDateShort = (dateString) => {
    const date = parseLocalDate(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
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

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  // Sort by effective date so recurring holidays appear in correct order for the selected year
  const sortedHolidays = useMemo(() => {
    const arr = [...filteredHolidays];
    arr.sort((a, b) => {
      const da = parseLocalDate(getEffectiveDateString(a));
      const db = parseLocalDate(getEffectiveDateString(b));
      return da - db;
    });
    return arr;
  }, [filteredHolidays]);

  const totalHolidays = sortedHolidays.length;
  const paginatedHolidays = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedHolidays.slice(start, start + pageSize);
  }, [sortedHolidays, page]);

  useEffect(() => {
    setPage(1);
  }, [sortedHolidays.length]);

  // Reset to first page when search changes
  useEffect(() => {
    setPage(1);
  }, [search]);

  // Group by month (page)
  const holidaysByMonth = paginatedHolidays.reduce((acc, holiday) => {
    const date = parseLocalDate(getEffectiveDateString(holiday));
    const month = date.getMonth() + 1;
    if (!acc[month]) {
      acc[month] = [];
    }
    acc[month].push(holiday);
    return acc;
  }, {});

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
        <div className="headerInfo">
          <h2 className="pageTitle">My Holidays</h2>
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
            {Array.from({ length: 3 }, (_, i) => {
              const year = new Date().getFullYear() + i;
              return (
                <option key={year} value={year}>
                  {year}
                </option>
              );
            })}
          </select>
        </div>
      </section>

      <section className="listResults">
        {totalHolidays === 0 ? (
          <div className="empty-state">
            <h3>No holidays found</h3>
            <p>
              {search.trim()
                ? "No holidays match your search criteria. Try adjusting your search."
                : `There are no public holidays configured for your country in ${selectedYear}.`}
            </p>
          </div>
        ) : (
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
                    const req = requestsByHoliday[holiday.id];
                    const status = req?.status;
                    const statusClass = status
                      ? status === "approved"
                        ? "status-approved"
                        : status === "denied"
                        ? "status-denied"
                        : status === "in_review"
                        ? "status-in-review"
                        : "status-requested"
                      : "";
                    const statusLabel =
                      status === "requested"
                        ? "Requested"
                        : status === "in_review"
                        ? "In Review"
                        : status === "approved"
                        ? "Approved"
                        : status === "denied"
                        ? "Denied"
                        : null;
                    return (
                      <div key={holiday.id} className="userCard countryCard">
                        <div className="holidayDate">
                          <span className="dayNumber">
                            {parseLocalDate(getEffectiveDateString(holiday)).getDate()}
                          </span>
                          <span className="dayName">
                            {parseLocalDate(getEffectiveDateString(holiday)).toLocaleDateString(
                              "en-US",
                              { weekday: "short" }
                            )}
                          </span>
                        </div>
                        <div className="userInfo">
                          <h4 className="holidayName">{holiday.name}</h4>
                          <p className="holidayFullDate">
                            {formatDate(getEffectiveDateString(holiday))}
                          </p>
                          {holiday.description && (
                            <p className="holidayDescription">
                              {holiday.description}
                            </p>
                          )}
                          {req && (
                            <p className="holidayDescription holidayChangeNote">
                              Change request to{" "}
                              <strong>{formatDateShort(req.start_date)}</strong>
                              {statusLabel ? ` — ${statusLabel}` : ""}
                            </p>
                          )}
                        </div>
                        <div className="userOffice">
                          {status && (
                            <span className={`statusBadge ${statusClass}`}>
                              {statusLabel || ""}
                            </span>
                          )}
                        </div>
                        <div className="userBtns">
                          {!holiday.is_custom && (
                            <button
                              className="userAccessBtn"
                              title="Change Holiday"
                              aria-label="Change holiday"
                              data-tooltip="Change holiday"
                              data-tooltip-pos="bottom"
                              onClick={() => {
                                setEditing(holiday);
                                setIsEditOpen(true);
                              }}
                            >
                              <Edit />
                            </button>
                          )}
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
        )}
      </section>
      <Suspense fallback={<GlobalLoader text="Preparing form..." />}> 
        {isEditOpen && (
          <HolidayDateChangeModal
            isOpen={isEditOpen}
            onClose={() => setIsEditOpen(false)}
            user={user}
            holiday={editing}
            onSubmitted={async () => {
              await loadHolidayRequests();
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
