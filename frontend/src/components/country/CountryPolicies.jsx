import {
  useState,
  useEffect,
  Suspense,
  lazy,
  useCallback,
  useMemo,
} from "react";
import GlobalLoader from "../shared/GlobalLoader";
import {
  Search,
  Plus,
  Edit,
  Delete,
  ArrowLeft,
  LoaderIcon,
} from "../../assets/accessIcons";
import { showSuccess, showError, showConfirm } from "../../services/alerts";
import Pagination from "../shared/Pagination";

// Lazy load modal
const PolicyModal = lazy(() => import("./PolicyModal"));

export default function CountryPolicies({ countryId, onBack }) {
  //init
  const [search, setSearch] = useState("");
  const [contractType, setContractType] = useState("EMPLOYEE");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [isModalLoading, setIsModalLoading] = useState(false);
  const [policies, setPolicies] = useState([]);
  const [countryInfo, setCountryInfo] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch policies by country
  const fetchPolicies = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      //get token to make request
      const token = localStorage.getItem("token");
      if (!token) {
        console.error("No auth token found");
        return;
      }

      // Fetch policies
      const policiesResponse = await fetch(
        `http://localhost:4000/policies/country/${countryId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (!policiesResponse.ok) {
        console.error("Failed to fetch policies.");
      }
      //polcies info
      const policiesData = await policiesResponse.json();
      setPolicies(Array.isArray(policiesData) ? policiesData : []);

      // Fetch country info
      const countryResponse = await fetch(
        `http://localhost:4000/countries/${countryId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );

      if (countryResponse.ok) {
        const countryData = await countryResponse.json();
        setCountryInfo(countryData);
      }
    } catch (err) {
      setError(err);
      console.error("Error fetching policies:", err);
      setPolicies([]);
      showError("Failed to load policies");
    } finally {
      setIsLoading(false);
    }
  }, [countryId]);

  // Initial fetch
  useEffect(() => {
    fetchPolicies();
  }, [fetchPolicies]);

  //filter policies by contract
  const filteredPolicies = useMemo(
    () =>
      policies.filter((p) => {
        const foundSearch =
          !search ||
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.time_off_type_name.toLowerCase().includes(search.toLowerCase());

        // Filter by contract type
        const contractSearch =
          p.contract_type && p.contract_type === contractType;

        return foundSearch && contractSearch;
      }),
    [policies, search, contractType]
  );

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalPolicies = filteredPolicies.length;
  const paginatedPolicies = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredPolicies.slice(start, start + pageSize);
  }, [filteredPolicies, page]);

  useEffect(() => {
    setPage(1);
  }, [search, contractType]);
  //reload policies
  const refreshPolicies = () => {
    fetchPolicies();
  };

  //Delete policy
  const deletePolicy = async (policyId) => {
    const confirmed = await showConfirm({
      title: "Delete Policy",
      text: "Are you sure you want to delete this policy? This action cannot be undone and will also remove all related policy rules.",
      confirmButtonText: "Delete",
    });
    if (!confirmed) return;

    try {
      const token = localStorage.getItem("token");
      const response = await fetch(
        `http://localhost:4000/policies/${policyId}`,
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
          "Error deleting policy: Unexpected response from server."
        );
      }

      // Refresh policies list
      refreshPolicies();
      showSuccess("Policy deleted successfully");

      //close modal
      setIsModalOpen(false);
      setEditingPolicy(null);
    } catch (error) {
      console.error("Error deleting policy:", error);
      showError("Error deleting policy. Please try again.");
    }
  };
  // Render
  if (isLoading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading policies...</span>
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
            Country Policies {countryInfo && `- ${countryInfo.name}`}
          </h2>
        </div>
      </div>

      <section className="functionsBar">
        <div className="searchContainer">
          <input
            type="text"
            placeholder="Search policies..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>

        <div className="filterGroup">
          <label className="filterLabel">Contract Type:</label>
          <select
            value={contractType}
            onChange={(e) => setContractType(e.target.value)}
            className="filterSelect"
          >
            <option value="EMPLOYEE">Employee</option>
            <option value="CONSULTANT">Consultant</option>
          </select>
        </div>

        <button
          className="newUserBtn"
          onClick={() => {
            setIsModalLoading(true);
            setEditingPolicy(null);
            setTimeout(() => {
              setIsModalOpen(true);
              setIsModalLoading(false);
            }, 400);
          }}
        >
          <Plus /> New Policy
        </button>
      </section>

      <section className="listResults">
        {error ? (
          <div className="empty-state">
            <h3>Could not load countries</h3>
            <p>
              There was a problem loading the policies list. Please try again
              later.
            </p>
          </div>
        ) : totalPolicies > 0 ? (
          <>
            <div className="listResultsContainer">
              <div className="listGrid">
                {paginatedPolicies.map((policy) => (
                <div className="policyCard" key={policy.id}>
                  <div className="policyMainInfo">
                    <h3 className="policyName">{policy.name}</h3>
                    <div className="policyType">
                      <strong>Type:</strong> {policy.time_off_type_name}
                    </div>
                    <div className="contractTypes">
                      <strong>Applies to:</strong>{" "}
                      {policy.contract_type
                        ? policy.contract_type === "EMPLOYEE"
                          ? "Employees"
                          : "Consultants"
                        : "All"}
                    </div>
                  </div>
                  <div className="userBtns">
                    <button
                      className="userAccessBtn"
                      onClick={() => {
                        setIsModalLoading(true);
                        setTimeout(() => {
                          setEditingPolicy(policy);
                          setIsModalOpen(true);
                          setIsModalLoading(false);
                        }, 400);
                      }}
                      title="Edit Policy"
                    >
                      <Edit />
                    </button>
                    <button
                      className="userAccessBtn deleteBtn"
                      onClick={() => deletePolicy(policy.id)}
                      title="Delete Policy"
                    >
                      <Delete />
                    </button>
                  </div>
                </div>
              ))}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalPolicies}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h3>No policies found</h3>
            <p>
              {search
                ? "No policies match your search criteria. Try adjusting your search."
                : "No policies have been created for this country yet. Click 'New Policy' to add the first policy."}
            </p>
          </div>
        )}
      </section>

      {isModalLoading && <GlobalLoader text="Loading policy..." />}
      {isModalOpen && !isModalLoading && (
        <Suspense fallback={null}>
          <PolicyModal
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditingPolicy(null);
            }}
            editingPolicy={editingPolicy}
            countryId={countryId}
            refreshPolicies={refreshPolicies}
          />
        </Suspense>
      )}
    </div>
  );
}
