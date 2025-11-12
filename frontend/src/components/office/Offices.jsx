import { useState, useEffect, Suspense, lazy, useMemo } from "react";
import { Search, Plus, Edit, LoaderIcon } from "../../assets/accessIcons";
import GlobalLoader from "../shared/GlobalLoader";
import Pagination from "../shared/Pagination";
import {
  getOffices,
  getCountries,
  getOfficesByCountry,
  getOfficeById,
} from "../../services/api";


// Lazy load modal
const OfficeModal = lazy(() => import("./OfficeModal"));

export default function Offices() {
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("all");
  const [countries, setCountries] = useState([]);
  const [offices, setOffices] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOffice, setEditingOffice] = useState(null);

  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingOffices, setLoadingOffices] = useState(false);
  const [officesError, setOfficesError] = useState(null);
  const [isFetching, setIsFetching] = useState(false);

  // Filtered offices based on search and country
  const filteredOffices = useMemo(() => {
    let filtered = [...offices];

    // Filter by country if a specific country is selected
    if (country !== "all") {
      filtered = filtered.filter((office) => {
        if (!office.country_id) return false; // Exclude offices with undefined/null country_id
        const officeCountryId = String(office.country_id);
        const selectedCountry = String(country);
        return officeCountryId === selectedCountry;
      });
    }

    // Filter by search text
    if (search) {
      filtered = filtered.filter(
        (office) =>
          office.name?.toLowerCase().includes(search.toLowerCase()) ||
          office.country_name?.toLowerCase().includes(search.toLowerCase())
      );
    }

    return filtered;
  }, [offices, search, country]);

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalOffices = filteredOffices.length;
  const paginatedOffices = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredOffices.slice(start, start + pageSize);
  }, [filteredOffices, page]);

  useEffect(() => {
    setPage(1);
  }, [search, country]);

  useEffect(() => {
    setLoadingCountries(true);
    getCountries()
      .then((data) => setCountries(Array.isArray(data) ? data : []))
      .catch((err) => {
        console.error("Error fetching countries:", err);
        setCountries([]);
      })
      .finally(() => setLoadingCountries(false));
  }, []);

  useEffect(() => {
    setLoadingOffices(true);
    setOfficesError(null);
    const fetchFn =
      country === "all" ? getOffices : () => getOfficesByCountry(country);
    fetchFn()
      .then((data) => {
        setOffices(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        console.error("Error fetching offices:", err);
        setOfficesError(err.message || "Failed to load offices");
        setOffices([]);
      })
      .finally(() => setLoadingOffices(false));
  }, [country]);

  const getInfoOffice = (officeId) => {
    setIsFetching(true);
    setIsModalOpen(false);
    setTimeout(async () => {
      try {
        const data = await getOfficeById(officeId);
        setEditingOffice(data);
        setIsModalOpen(true);
      } catch (err) {
        console.error(err);
        alert("Error loading office data");
      } finally {
        setIsFetching(false);
      }
    }, 0);
  };

  const refreshOffices = async () => {
    setLoadingOffices(true);
    setOfficesError(null);
    const fetchFn =
      country === "all" ? getOffices : () => getOfficesByCountry(country);
    fetchFn()
      .then((data) => setOffices(Array.isArray(data) ? data : []))
      .catch((err) => {
        console.error("Error refreshing offices:", err);
        setOfficesError(err.message || "Failed to refresh offices");
        setOffices([]);
      })
      .finally(() => setLoadingOffices(false));
  };
  // Render
  if (loadingOffices) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading offices...</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="contentMain">
      {isFetching && <GlobalLoader text="Loading office..." />}

      <section className="functionsBar">
        <div className="searchContainer">
          <input
            type="text"
            placeholder="Search office..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>

        <div className="filterGroup">
          <label className="filterLabel">Filter by country:</label>
          <div className="select-container">
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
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
          </div>
        </div>

        <button
          className="newUserBtn"
          onClick={() => {
            setIsFetching(true);
            setIsModalOpen(false);
            setTimeout(() => {
              setEditingOffice(null);
              setIsModalOpen(true);
              setIsFetching(false);
            }, 0);
          }}
        >
          <Plus /> New Office
        </button>
      </section>

      <section className="listResults">
        {officesError ? (
          <div className="empty-state">
            <h3>Could not load offices</h3>
            <p>
              There was a problem loading the offices list. Please try again
              later.
            </p>
          </div>
        ) : totalOffices > 0 ? (
          <>
            <div className="listResultsContainer">
              <div className="listGrid">
                {paginatedOffices.map((office) => (
              <div className="userCard" key={office.id}>
                <div className="userInfo">
                  <h3>{office.name}</h3>
                  <h4>
                    {office.employee_count
                      ? `${office.employee_count} ${
                          office.employee_count === 1 ? "employee" : "employees"
                        }`
                      : "No employees"}
                  </h4>
                </div>
                <div className="userOffice">
                  <p>{office.country_name || "N/A"}</p>
                </div>
                <div className="userBtns">
                  <button
                    className="userAccessBtn"
                    onClick={() => getInfoOffice(office.id)}
                    title="Edit office"
                    aria-label="Edit office"
                    data-tooltip="Edit office"
                    data-tooltip-pos="bottom"
                  >
                    <Edit />
                  </button>
                </div>
              </div>
            ))}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalOffices}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No offices found</h3>
            <p>
              {search || country !== "all"
                ? "No offices match your current search criteria. Try adjusting your filters."
                : "No offices have been added yet. Click 'New Office' to add the first office."}
            </p>
          </div>
        )}
      </section>

      {isModalOpen && (
        <Suspense fallback={null}>
          <OfficeModal
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditingOffice(null);
            }}
            countries={countries}
            editingOffice={editingOffice}
            refreshOffices={refreshOffices}
          />
        </Suspense>
      )}
    </div>
  );
}
