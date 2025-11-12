import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  Suspense,
  lazy,
} from "react";
import GlobalLoader from "../shared/GlobalLoader";
import { showError } from "../../services/alerts";
import { Search, Info, LoaderIcon } from "../../assets/accessIcons";
import Pagination from "../shared/Pagination";

const OfficeRequestInfoModal = lazy(() => import("./OfficeRequestInfoModal"));

export default function OfficeRequests({ officeId }) {
  const [requests, setRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("open");
  const [search, setSearch] = useState("");
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(false);

  const loadRequests = useCallback(async () => {
    if (!officeId) return;
    setIsLoading(true);
    try {
      const token = localStorage.getItem("token");
      // Map UI filter to API status query
      const statusMap = {
        open: "requested,in_review",
        approved: "approved",
        canceled: "denied",
      };
      const statusQuery = statusMap[statusFilter] || statusMap.open;
      const url = `http://localhost:4000/time-off-requests/office/${officeId}?status=${encodeURIComponent(
        statusQuery
      )}`;
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      if (response.ok) {
        const data = await response.json();
        setRequests(Array.isArray(data) ? data : []);
      } else {
        showError("Error loading office requests");
        setRequests([]);
      }
    } catch (error) {
      console.error("Error loading office requests:", error);
      showError("Error loading office requests");
      setRequests([]);
    } finally {
      setIsLoading(false);
    }
  }, [officeId, statusFilter]);

  // Prepare and open the details modal: fetch full request and mark as in_review if needed
  const openRequestDetails = async (requestId) => {
    if (!requestId) return;
    setIsFetching(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        `http://localhost:4000/time-off-requests/${requestId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      if (!res.ok) throw new Error("Failed to load request");
      let data = await res.json();

      // If request is in 'requested' state, mark as 'in_review' before showing modal
      if (data?.status === "requested") {
        try {
          const upd = await fetch(
            `http://localhost:4000/time-off-requests/${data.id}`,
            {
              method: "PUT",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ status: "in_review" }),
            }
          );
          if (upd.ok) {
            const payload = await upd.json();
            data = payload?.request ?? data;
            // notify parent list about the status change
            setRequests((prev) =>
              prev.map((r) => (r.id === data.id ? { ...r, ...data } : r))
            );
          }
        } catch (e) {
          console.warn("Failed to mark request as in_review:", e);
        }
      }

      // Prefetch balance metrics for non-holiday requests so the modal can open
      // only when balances are ready (avoid showing partial/N/A values).
      if (data?.is_holiday_request !== true && data?.time_off_type_id) {
        try {
          const balRes = await fetch(
            `http://localhost:4000/balances/user/${data.user_id}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            }
          );
          if (balRes.ok) {
            const rows = await balRes.json();
            const match = Array.isArray(rows)
              ? rows.find((r) => r.time_off_type_id === data.time_off_type_id)
              : null;
            data.balance_metrics = match || null;
          } else {
            data.balance_metrics = null;
          }
        } catch (e) {
          console.warn("Failed to load balance metrics:", e);
          data.balance_metrics = null;
        }
      } else {
        data.balance_metrics = null;
      }

      // Open modal with preloaded data (including balance_metrics)
      setSelectedRequest({ ...data, __preloaded: true });
      setIsInfoModalOpen(true);
    } catch (e) {
      console.error(e);
      showError("Error loading request details");
    } finally {
      setIsFetching(false);
    }
  };

  // Fetch requests for this office based on current filter
  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  // Format dates
  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // search filter
  const filteredRequests = useMemo(() => {
    if (!search) return requests;
    const term = search.toLowerCase();
    return requests.filter((r) => {
      const fullName = `${r.first_name || ""} ${r.last_name || ""}`.trim();
      const typeLabel = r.is_holiday_request
        ? "Holiday Date Change"
        : r.time_off_type_name || "";
      return (
        fullName.toLowerCase().includes(term) ||
        (r.email || "").toLowerCase().includes(term) ||
        typeLabel.toLowerCase().includes(term)
      );
    });
  }, [requests, search]);

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalRequests = filteredRequests.length;
  const paginatedRequests = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRequests.slice(start, start + pageSize);
  }, [filteredRequests, page]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  if (isLoading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading office requests...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <section className="functionsBar">
        <div className="searchContainer" id="searchContainer">
          <input
            type="text"
            placeholder="Search by employee or type..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="searchInput"
          />
          <Search />
        </div>

        <button
          className="filtersToggleBtn"
          onClick={() => setIsFiltersOpen(!isFiltersOpen)}
        >
          Filters {isFiltersOpen ? "−" : "+"}
        </button>

        <div className={`filtersContainer ${isFiltersOpen ? "open" : ""}`}>
          <div className="filterGroup">
            <label className="filterLabel">Filter by status:</label>
            <div className="select-container">
              <select
                className="filterSelect"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="open">Requested + In Review</option>
                <option value="approved">Approved</option>
                <option value="canceled">Canceled</option>
              </select>
              {isLoading && <div className="simple-loader">Loading...</div>}
            </div>
          </div>
        </div>
      </section>
      <section className="listResults">
        {filteredRequests.length === 0 ? (
          <div className="empty-state">
            <h3>
              {search
                ? "No requests found"
                : statusFilter === "approved"
                ? "No approved requests"
                : statusFilter === "canceled"
                ? "No canceled requests"
                : "No requested or in-review requests"}
            </h3>
            <p>
              {search
                ? "No requests match your search criteria. Try adjusting your search or filters."
                : "There are no records for the selected filter."}
            </p>
          </div>
        ) : (
          <div className="listGrid">
            {paginatedRequests.map((request) => {
              const typeLabel = request.is_holiday_request
                ? "Holiday Date Change"
                : request.time_off_type_name || "Time Off";
              return (
                <div className="userCard countryCard" key={request.id}>
                  <div className="countryMainInfo">
                    <h3 className="countryName">{typeLabel}</h3>
                    <p className="officeText">
                      {request.first_name} {request.last_name}
                    </p>
                    <div className="countryYearType">
                      <span
                        className={`statusBadge status-${request.status.replace(
                          "_",
                          "-"
                        )}`}
                      >
                        {request.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="countryOfficesHorizontal">
                      <p className="officesListHorizontal">
                        <strong>Request Date:</strong>{" "}
                        {formatDate(request.request_date)}
                      </p>
                    </div>
                  </div>
                  <div className="userBtns">
                    <button
                      className="userAccessBtn"
                      onClick={() => openRequestDetails(request.id)}
                      title="View details"
                      aria-label="View details"
                      data-tooltip="View details"
                      data-tooltip-pos="bottom"
                    >
                      <Info />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Pagination
          total={totalRequests}
          page={page}
          pageSize={pageSize}
          onChange={setPage}
        />
      </section>
      {isFetching && <GlobalLoader text="Loading request..." />}

      {isInfoModalOpen && !isFetching && (
        <Suspense fallback={null}>
          <OfficeRequestInfoModal
            isOpen={isInfoModalOpen}
            onClose={() => {
              setIsInfoModalOpen(false);
            }}
            request={selectedRequest}
            onStatusChange={async (updated) => {
              setRequests((prev) =>
                prev.map((r) =>
                  r.id === updated.id ? { ...r, ...updated } : r
                )
              );
              setSelectedRequest((prev) =>
                prev && prev.id === updated.id ? { ...prev, ...updated } : prev
              );
              await loadRequests();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
