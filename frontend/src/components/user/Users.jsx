import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  Suspense,
  lazy,
} from "react";
import {
  Search,
  Plus,
  EmployeeDetails,
  Edit,
  BalanceAccess,
  LoaderIcon,
} from "../../assets/accessIcons";
import {
  getUsers,
  getCountries,
  getOfficesByCountry,
} from "../../services/api";
import { showError } from "../../services/alerts";
import Pagination from "../shared/Pagination";
import GlobalLoader from "../shared/GlobalLoader";

// Lazy-load modals
const UserModal = lazy(() => import("./UserModal"));
const UserRequestsHistoryModal = lazy(() =>
  import("./UserRequestsHistoryModal")
);


export default function Users({ onBalanceAccess }) {
  // Filters
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("all");
  const [office, setOffice] = useState("all");

  // Loading flags
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingOffices, setLoadingOffices] = useState(false);

  // Data
  const [countries, setCountries] = useState([]);
  const [offices, setOffices] = useState([]);
  const [users, setUsers] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyUser, setHistoryUser] = useState(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [usersError, setUsersError] = useState(null);

  // Logged-in user and role checks
  const loggedUser = useMemo(
    () => JSON.parse(localStorage.getItem("user") || "{}"),
    []
  );
  const isOfficeRole = loggedUser && loggedUser.role_name === "office";

  // Update filters
  const updateFilter = useCallback((key, value) => {
    if (key === "search") setSearch(value);
    if (key === "country") {
      setCountry(value);
      setOffice("all"); // Reset office on country change
    }
    if (key === "office") setOffice(value);
  }, []);

  // Filter data
  const filteredUsers = useMemo(() => {
    let filtered = [...users];

  // Search filter
    if (search) {
      const searchTerm = search.toLowerCase();
      filtered = filtered.filter(
        (user) =>
          user.first_name?.toLowerCase().includes(searchTerm) ||
          user.last_name?.toLowerCase().includes(searchTerm) ||
          user.email?.toLowerCase().includes(searchTerm)
      );
    }

    // Filter by country
    if (country !== "all") {
      filtered = filtered.filter((user) => user.country_id === country);
    }

    // Filter by office — if the logged user is an office user, lock to their office
    let effectiveOffice;
    if (isOfficeRole) {
      effectiveOffice = loggedUser.office_id || "all";
    } else {
      // do not implicitly prefer loggedUser.office_id for non-office roles
      effectiveOffice = office;
    }

    if (effectiveOffice !== "all") {
      filtered = filtered.filter((user) => user.office_id === effectiveOffice);
    }

    return filtered;
  }, [users, search, country, office, isOfficeRole, loggedUser]);

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalUsers = filteredUsers.length;
  const paginatedUsers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, page]);

  // Reset page on filter change
  useEffect(() => {
    setPage(1);
  }, [search, country, office]);

  // Async helpers for loading flags
  const executeAsyncCountries = useCallback(async (asyncFn) => {
    try {
      setLoadingCountries(true);
      return await asyncFn();
    } finally {
      setLoadingCountries(false);
    }
  }, []);

  const executeAsyncOffices = useCallback(async (asyncFn) => {
    try {
      setLoadingOffices(true);
      return await asyncFn();
    } finally {
      setLoadingOffices(false);
    }
  }, []);

  const executeAsyncUsers = useCallback(async (asyncFn) => {
    try {
      setLoadingUsers(true);
      return await asyncFn();
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  // Load offices for selected country
  useEffect(() => {
    let isMounted = true;

    // If logged user is an office role, we don't show/allow changing offices.
    // Ensure the office filter is set to the user's office and skip fetching.
    if (isOfficeRole) {
      if (isMounted) {
        setOffices([]);
        setOffice(loggedUser.office_id || "all");
      }
      return () => {
        isMounted = false;
      };
    }

    if (country !== "all") {
      executeAsyncOffices(async () => {
        const data = await getOfficesByCountry(country);
        if (isMounted) {
          setOffices(Array.isArray(data) ? data : []);
          setOffice("all"); // Reset office filter
        }
        return data;
      }).catch((err) => {
        console.error("Error fetching offices:", err);
        if (
          !err.message.includes("session") &&
          !err.message.includes("login")
        ) {
          console.warn("Failed to load offices for country:", country);
        }
        if (isMounted) {
          setOffices([]);
        }
      });
    } else {
      if (isMounted) {
        setOffices([]);
        setOffice("all");
      }
    }

    return () => {
      isMounted = false;
    };
  }, [country, executeAsyncOffices, isOfficeRole, loggedUser]);

  // Load users with filters
  const fetchUsers = useCallback(async () => {
    setUsersError(null); // Reset error state
    return executeAsyncUsers(async () => {
      // Create filters; if the logged user is an office role, force their office
      const filters = {
        search,
        country,
        office: isOfficeRole ? loggedUser.office_id || "all" : office,
      };

      const data = await getUsers(filters);
      setUsers(Array.isArray(data) ? data : []);
      return data;
    }).catch((err) => {
      console.error("Error fetching users:", err);
      setUsersError(err.message || "Failed to load users");
      if (!err.message.includes("session") && !err.message.includes("login")) {
        showError("Failed to load users");
      }
      setUsers([]);
    });
  }, [search, country, office, executeAsyncUsers, isOfficeRole, loggedUser]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Load countries on mount
  useEffect(() => {
    executeAsyncCountries(async () => {
      const data = await getCountries();
      const countriesArray = Array.isArray(data) ? data : [];
      setCountries(countriesArray);
      return data;
    }).catch((err) => {
      console.error("Error fetching countries on mount:", err);
      setCountries([]);
    });
  }, [executeAsyncCountries]); 

 
  if (loadingUsers) {
    return (
      <div className="contentMain">
        <section className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading employees...</span>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <section className="functionsBar">
        <div className="searchContainer" id="searchContainer">
          <input
            type="text"
            placeholder="Search employee..."
            value={search}
            onChange={(e) => updateFilter("search", e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>
        {!isOfficeRole && (
          <>
            <button
              className="filtersToggleBtn"
              onClick={() => setIsFiltersOpen(!isFiltersOpen)}
            >
              Filters {isFiltersOpen ? "−" : "+"}
            </button>
            <div className={`filtersContainer ${isFiltersOpen ? "open" : ""}`}>
          <div className="filterGroup">
            <label className="filterLabel">Filter by country:</label>
            <div className="select-container">
              <select
                value={country}
                onChange={(e) => updateFilter("country", e.target.value)}
                className="filterSelect"
                disabled={loadingCountries}
              >
                <option value="all">
                  {loadingCountries ? "Loading countries..." : "All"}
                </option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {loadingCountries && (
                <div className="simple-loader">Loading...</div>
              )}
            </div>
          </div>

          <div className="filterGroup">
            <label className="filterLabel">Filter by office:</label>
            <div className="select-container">
              <select
                value={office}
                onChange={(e) => updateFilter("office", e.target.value)}
                className="filterSelect"
                disabled={country === "all" || loadingOffices}
              >
                <option value="all">
                  {loadingOffices ? "Loading offices..." : "All"}
                </option>
                {offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              {loadingOffices && (
                <div className="simple-loader">Loading...</div>
              )}
            </div>
          </div>
            </div>
          </>
        )}

        <button
          className="newUserBtn"
          onClick={() => {
            setEditingUser(null);
            setIsModalOpen(true);
          }}
        >
          <Plus /> New User
        </button>
      </section>

      <section className="listResults">
        {usersError ? (
            <div className="empty-state">
              <h3>Could not load employees</h3>
              <p>
                {usersError === "Failed to load users"
                  ? "There was a problem connecting to the server. Please check your internet connection and try again."
                  : usersError}
              </p>
              <button
                onClick={fetchUsers}
                className="submitBtn retryBtnSpacing"
              >
                Try Again
              </button>
            </div>
          ) : totalUsers > 0 ? (
          <>
            <div className="listResultsContainer">
              <div className="listGrid">
                {paginatedUsers.map((u) => (
                <div className="userCard" key={u.id}>
                  <div className="userInfo">
                    <h3>
                      {u.first_name} {u.last_name}
                    </h3>
                    <h4>{u.email}</h4>
                  </div>
                  <div className="userOffice">
                    <p>
                      {u.country_name || "N/A"} – {u.office_name || "N/A"}
                    </p>
                    <p className="contractTypeText">
                      {u.contract_type === "CONSULTANT"
                        ? "Consultant"
                        : "Employee"}
                    </p>
                  </div>
                  <div className="userBtns">
                    <button
                      className="userAccessBtn"
                      onClick={() => {
                        setHistoryUser(u);
                        setIsHistoryOpen(true);
                      }}
                      title="View requests history"
                      aria-label="View requests history"
                      data-tooltip="View requests history"
                      data-tooltip-pos="bottom"
                    >
                      <EmployeeDetails />
                    </button>
                    <button
                      className="userAccessBtn"
                      onClick={() => {
                        setEditingUser(u);
                        setIsModalOpen(true);
                      }}
                      title="Edit user"
                      aria-label="Edit user"
                      data-tooltip="Edit user"
                      data-tooltip-pos="bottom"
                    >
                      <Edit />
                    </button>
                    <button
                      className="userAccessBtn"
                      onClick={() => onBalanceAccess && onBalanceAccess(u.id)}
                      title="View balance"
                      aria-label="View balance"
                      data-tooltip="View balance"
                      data-tooltip-pos="bottom"
                    >
                      <BalanceAccess />
                    </button>
                  </div>
                </div>
              ))}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalUsers}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No employees found</h3>
            <p>
              {search || country !== "all" || office !== "all"
                ? "No employees match your current search criteria. Try adjusting your filters."
                : "No employees have been added yet. Click 'New User' to add the first employee."}
            </p>
          </div>
        )}
      </section>

      <Suspense fallback={<GlobalLoader text="Preparing form..." />}> 
        <UserModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingUser(null);
          }}
          countries={countries}
          editingUser={editingUser}
          refreshUsers={fetchUsers}
        />
        <UserRequestsHistoryModal
          isOpen={isHistoryOpen}
          onClose={() => {
            setIsHistoryOpen(false);
            setHistoryUser(null);
          }}
          user={historyUser}
        />
      </Suspense>
    </div>
  );
}
