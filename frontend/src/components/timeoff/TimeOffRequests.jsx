// Normalize to local midnight
function normalizeDate(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
import { useState, useEffect, useMemo, Suspense, lazy } from "react";
import { Plus, Info, LoaderIcon } from "../../assets/accessIcons";
import { showError } from "../../services/alerts";
import GlobalLoader from "../shared/GlobalLoader";
const TimeOffRequestModal = lazy(() => import("./TimeOffRequestModal"));
const RequestInfoModal = lazy(() => import("./RequestInfoModal"));
import Pagination from "../shared/Pagination";

// User time-off requests with create/details modals
export default function TimeOffRequests({ user }) {
  const [requests, setRequests] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);

  // Load requests
  useEffect(() => {
    const loadRequests = async () => {
      setIsLoading(true);
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(
          `http://localhost:4000/time-off-requests/user/${user.id}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );
        if (response.ok) {
          const data = await response.json();
          // Hide holiday change requests from the user's own list
          const visible = Array.isArray(data)
            ? data.filter((r) => r.is_holiday_request !== true)
            : [];
          setRequests(visible);
        } else {
          showError("Error loading time off requests");
          setRequests([]);
        }
      } catch (error) {
        console.error("Error loading requests:", error);
        showError("Error loading time off requests");
        setRequests([]);
      } finally {
        setIsLoading(false);
      }
    };
    if (user?.id) {
      loadRequests();
    }
  }, [user]);

  // Refresh after create
  const refreshRequests = async () => {
    const token = localStorage.getItem("token");
    const response = await fetch(
      `http://localhost:4000/time-off-requests/user/${user.id}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    if (response.ok) {
      const data = await response.json();
      const visible = Array.isArray(data)
        ? data.filter((r) => r.is_holiday_request !== true)
        : [];
      setRequests(visible);
    }
  };

  const getStatusDisplay = (status) => {
    switch (status) {
      case "requested":
        return { label: "Requested", className: "status-requested" };
      case "in_review":
        return { label: "In Review", className: "status-in-review" };
      case "approved":
        return { label: "Approved", className: "status-approved" };
      case "denied":
        return { label: "Denied", className: "status-denied" };
      default:
        return { label: "Unknown", className: "status-unknown" };
    }
  };

  // Format dates
  const formatDate = (dateString) => {
    return normalizeDate(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalRequests = requests.length;
  const paginatedRequests = useMemo(() => {
    const start = (page - 1) * pageSize;
    return requests.slice(start, start + pageSize);
  }, [requests, page]);

  useEffect(() => {
    setPage(1);
  }, [requests.length]);

  if (isLoading) {
    return (
      <div className="contentMain">
        <section className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading your time off requests...</span>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <section className="functionsBar">
        <div className="headerInfo" style={{ flex: 1 }}>
          <h2 style={{ margin: 0, color: "var(--text-blue)" }}>
            My Time Off Requests
          </h2>
        </div>
        <button className="newUserBtn" onClick={() => setIsModalOpen(true)}>
          <Plus /> New Request
        </button>
      </section>
      <section className="listResults">
        {requests.length === 0 ? (
          <div className="empty-state">
            <h3>No time off requests yet</h3>
            <p>Click "New Request" to submit your first time off request</p>
          </div>
        ) : (
          <div className="listGrid">
            {paginatedRequests.map((request) => {
              const statusDisplay = getStatusDisplay(request.status);
              return (
                <div className="userCard countryCard" key={request.id}>
                  <div className="countryMainInfo">
                    <h3 className="countryName">
                      {request.time_off_type_name}
                    </h3>
                    <div className="countryYearType">
                      <span
                        className={`statusBadge ${statusDisplay.className}`}
                      >
                        {statusDisplay.label}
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
                      onClick={() => {
                        setSelectedRequest(request);
                        setIsInfoModalOpen(true);
                      }}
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
      <Suspense fallback={<GlobalLoader text="Preparing form..." />}>
        {isModalOpen && (
          <TimeOffRequestModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            user={user}
            onRequestCreated={refreshRequests}
            requests={requests}
          />
        )}
      </Suspense>

      <Suspense fallback={<GlobalLoader text="Loading request..." />}>
        {isInfoModalOpen && (
          <RequestInfoModal
            isOpen={isInfoModalOpen}
            onClose={() => setIsInfoModalOpen(false)}
            request={selectedRequest}
          />
        )}
      </Suspense>
    </div>
  );
}
