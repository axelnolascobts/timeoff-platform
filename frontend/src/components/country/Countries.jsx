import {
  useState,
  useEffect,
  Suspense,
  lazy,
  useCallback,
  useMemo,
} from "react";
import {
  Search,
  Plus,
  Edit,
  Rule,
  Balance,
  LoaderIcon,
} from "../../assets/accessIcons";
import GlobalLoader from "../shared/GlobalLoader";
import { getCountries, getOfficesByCountry } from "../../services/api";
import { showError } from "../../services/alerts";
import Pagination from "../shared/Pagination";

// Lazy load
const CountryModal = lazy(() => import("./CountryModal"));
const CountryPolicies = lazy(() => import("./CountryPolicies"));
const CountryHolidays = lazy(() => import("./CountryHolidays"));

export default function Countries() {
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCountry, setEditingCountry] = useState(null);
  const [countriesWithOffices, setCountriesWithOffices] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showPolicies, setShowPolicies] = useState(false);
  const [showHolidays, setShowHolidays] = useState(false);
  const [selectedCountryId, setSelectedCountryId] = useState(null);
  const [selectedCountryName, setSelectedCountryName] = useState("");
  const [isFetching, setIsFetching] = useState(false);

  // Fetch countries
  const fetchCountries = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await getCountries();
      const countriesArray = Array.isArray(data) ? data : [];

      // Fetch offices for each country
      const countriesWithOfficesData = await Promise.all(
        countriesArray.map(async (country) => {
          try {
            const offices = await getOfficesByCountry(country.id);
            return {
              ...country,
              offices: Array.isArray(offices) ? offices : [],
            };
          } catch (err) {
            console.error(
              `Error fetching offices for country ${country.name}:`,
              err
            );
            return {
              ...country,
              offices: [],
            };
          }
        })
      );

      setCountriesWithOffices(countriesWithOfficesData);
    } catch (err) {
      console.error("Error loading countries:", err);
      setError(err);
      setCountriesWithOffices([]);
      showError(
        "Could not load countries. Please try again later or check your connection."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchCountries();
  }, [fetchCountries]);

  // search filters
  const filteredCountries = useMemo(() => {
    return search
      ? countriesWithOffices.filter((c) =>
          c.name.toLowerCase().includes(search.toLowerCase())
        )
      : countriesWithOffices;
  }, [countriesWithOffices, search]);

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalCountries = filteredCountries.length;
  const paginatedCountries = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredCountries.slice(start, start + pageSize);
  }, [filteredCountries, page]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const refreshCountries = () => {
    fetchCountries();
  };
  //get policies from a country
  const getPolicies = (countryId) => {
    setSelectedCountryId(countryId);
    setShowPolicies(true);
  };
  //get holidays from a country
  const getHolidays = (countryId, countryName) => {
    setSelectedCountryId(countryId);
    setSelectedCountryName(countryName);
    setShowHolidays(true);
  };
  //handle the back to the countries information
  const backCountries = () => {
    setShowPolicies(false);
    setShowHolidays(false);
    setSelectedCountryId(null);
    setSelectedCountryName("");
  };

  // render policies component
  if (showPolicies && selectedCountryId) {
    return (
      <Suspense fallback={null}>
        <CountryPolicies countryId={selectedCountryId} onBack={backCountries} />
      </Suspense>
    );
  }

  // render holidays component
  if (showHolidays && selectedCountryId) {
    return (
      <Suspense fallback={null}>
        <CountryHolidays
          countryId={selectedCountryId}
          countryName={selectedCountryName}
          onBack={backCountries}
        />
      </Suspense>
    );
  }
  if (isLoading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading countries...</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="contentMain">
      <section className="functionsBar">
        <div className="searchContainer">
          <input
            type="text"
            placeholder="Search country..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>

        <button
          className="newUserBtn"
          onClick={() => {
            setEditingCountry(null);
            setIsModalOpen(true);
          }}
        >
          <Plus /> New Country
        </button>
      </section>

      <section className="listResults">
        {error ? (
          <div className="empty-state">
            <h3>Could not load countries</h3>
            <p>
              There was a problem loading the countries list. Please try again
              later.
            </p>
          </div>
        ) : totalCountries > 0 ? (
          <>
            <div className="listResultsContainer">
              <div className="listGrid">
                {paginatedCountries.map((country) => (
              <div className="userCard countryCard" key={country.id}>
                <div className="countryMainInfo">
                  <h3 className="countryName">{country.name}</h3>
                  <div className="countryYearType">
                    <span className="yearTypeBadge">
                      {country.year_type === "ANNIVERSARY"
                        ? "Anniversary"
                        : "Calendar"}{" "}
                      year
                    </span>
                  </div>
                  <div className="countryOfficesHorizontal">
                    {country.offices && country.offices.length > 0 ? (
                      <div className="officesListHorizontal">
                        {country.offices.map((office, index) => (
                          <span key={office.id}>
                            {office.name}
                            {index < country.offices.length - 1 && ", "}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="noOfficesHorizontal">No offices</span>
                    )}
                  </div>
                </div>
                <div className="userBtns">
                  <button
                    className="userAccessBtn"
                    onClick={() => {
                      setIsFetching(true);
                      setIsModalOpen(false);
                      setTimeout(() => {
                        setEditingCountry(country);
                        setIsModalOpen(true);
                        setIsFetching(false);
                      }, 0);
                    }}
                    title="Edit country"
                    aria-label="Edit country"
                    data-tooltip="Edit country"
                    data-tooltip-pos="bottom"
                  >
                    <Edit />
                  </button>
                  <button
                    className="userAccessBtn"
                    onClick={() => getPolicies(country.id)}
                    title="Manage policies"
                    aria-label="Manage policies"
                    data-tooltip="Manage policies"
                    data-tooltip-pos="bottom"
                  >
                    <Rule />
                  </button>
                  <button
                    className="userAccessBtn"
                    onClick={() => getHolidays(country.id, country.name)}
                    title="Manage holidays"
                    aria-label="Manage holidays"
                    data-tooltip="Manage holidays"
                    data-tooltip-pos="bottom"
                  >
                    <Balance />
                  </button>
                </div>
              </div>
            ))}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalCountries}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No countries found</h3>
            <p>
              {search
                ? "No countries match your search criteria. Try adjusting your search."
                : "No countries have been added yet. Click 'New Country' to add the first country."}
            </p>
          </div>
        )}
      </section>
      {isFetching && <GlobalLoader text="Loading country..." />}
      <Suspense fallback={null}>
        <CountryModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingCountry(null);
          }}
          editingCountry={editingCountry}
          refreshCountries={refreshCountries}
        />
      </Suspense>
    </div>
  );
}
