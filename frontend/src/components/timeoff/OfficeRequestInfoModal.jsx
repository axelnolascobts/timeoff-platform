import { useState, useEffect, useRef } from "react";
import ModalLayout from "../shared/ModalLayout";
import GlobalLoader from "../shared/GlobalLoader";
import { showError, showSuccess } from "../../services/alerts";

// View and act on a single office request; uses preloaded data when available
export default function OfficeRequestInfoModal({
  isOpen,
  onClose,
  request,
  onStatusChange,
}) {
  const [detailedRequest, setDetailedRequest] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const didMarkInReview = useRef(false);
  const [balanceMetrics, setBalanceMetrics] = useState(null);
  const [isBalanceLoading, setIsBalanceLoading] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  useEffect(() => {
    // Use parent-preloaded request if provided
    if (request && request.__preloaded) {
      setDetailedRequest(request);

      try {
        // If parent preloaded also provided balance metrics, use them and avoid
        // fetching again. Otherwise fetch as before.
        if (request?.is_holiday_request !== true && request?.time_off_type_id) {
          if (Object.prototype.hasOwnProperty.call(request, "balance_metrics")) {
            setBalanceMetrics(request.balance_metrics ?? null);
            setIsBalanceLoading(false);
          } else {
            const token = localStorage.getItem("token");
            // start loading balances and don't show the balance summary until ready
            fetchBalanceMetrics(token, request);
          }
        } else {
          setBalanceMetrics(null);
          setIsBalanceLoading(false);
        }
      } catch (e) {
        console.warn("Failed to fetch balance metrics for preloaded request:", e);
        setIsBalanceLoading(false);
      }
      return;
    }

    const fetchAndMaybeMarkInReview = async () => {
      if (!(isOpen && request?.id)) {
        setDetailedRequest(null);
        didMarkInReview.current = false;
        return;
      }
      setIsLoading(true);
      try {
        const token = localStorage.getItem("token");
        const res = await fetch(
          `http://localhost:4000/time-off-requests/${request.id}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }
        );
        if (!res.ok) throw new Error("Failed to load request");
        let data = await res.json();

        // Mark 'requested' -> 'in_review' once
        if (data?.status === "requested" && didMarkInReview.current === false) {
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
              const updated = await upd.json();
              data = updated?.request ?? data;
              didMarkInReview.current = true;
              // Bubble change to parent list
              if (typeof onStatusChange === "function") {
                onStatusChange(data);
              }
            }
          } catch (e) {
            console.warn("Failed to mark request as in_review:", e);
          }
        }

        setDetailedRequest(data);

        // Only fetch balance metrics for normal time off requests (not holiday date change)
        if (data?.is_holiday_request !== true && data?.time_off_type_id) {
          await fetchBalanceMetrics(token, data);
        } else {
          setBalanceMetrics(null);
          setIsBalanceLoading(false);
        }
      } catch (e) {
        console.error(e);
        showError("Error loading request details");
        setDetailedRequest(null);
      } finally {
        setIsLoading(false);
      }
    };

    fetchAndMaybeMarkInReview();
    // Reset flag when closing or switching
    return () => {
      if (!isOpen) didMarkInReview.current = false;
    };
  }, [isOpen, request]);

  // Load balance metrics (non-holiday)
  const fetchBalanceMetrics = async (token, reqLike) => {
    setIsBalanceLoading(true);
    try {
      const balRes = await fetch(
        `http://localhost:4000/balances/user/${reqLike.user_id}`,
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
          ? rows.find((r) => r.time_off_type_id === reqLike.time_off_type_id)
          : null;
        setBalanceMetrics(match || null);
      } else {
        setBalanceMetrics(null);
      }
    } catch (e) {
      console.warn("Failed to load balance metrics:", e);
      setBalanceMetrics(null);
    } finally {
      setIsBalanceLoading(false);
    }
  };

  // Safe local date for 'YYYY-MM-DD' strings
  const toLocalDate = (value) => {
    if (!value) return new Date(NaN);
    if (typeof value === "string") {
      const ymd = value.match(/^\d{4}-\d{2}-\d{2}$/);
      if (ymd) {
        const [y, m, d] = value.split("-").map(Number);
        return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
      }
    }
    return new Date(value);
  };
  const formatDate = (dateString) => {
    const d = toLocalDate(dateString);
    if (isNaN(d)) return "—";
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // Approve/Deny actions
  const handleStatusChange = async (nextStatus) => {
    if (!detailedRequest?.id || isActionLoading) return;
    setIsActionLoading(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(
        `http://localhost:4000/time-off-requests/${detailedRequest.id}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (!res.ok) throw new Error("Failed to update status");
      const payload = await res.json();
      const updated = payload?.request ?? {
        ...detailedRequest,
        status: nextStatus,
      };
      setDetailedRequest(updated);
      if (typeof onStatusChange === "function") onStatusChange(updated);
      // Refetch balance metrics to reflect used/pending changes
      try {
        const token = localStorage.getItem("token");
        await fetchBalanceMetrics(token, updated);
      } catch {}
      if (nextStatus === "approved") {
        showSuccess("Request approved");
      } else {
        showSuccess("Request denied");
      }
      // Auto-close modal after successful status change
      onClose && onClose();
    } catch (e) {
      console.error(e);
      showError("Could not update request status");
    } finally {
      setIsActionLoading(false);
    }
  };

  // Hide actions if finalized
  const showActionButtons =
    detailedRequest && !["approved", "denied"].includes(detailedRequest.status);

  const footer = showActionButtons ? (
    <div className="formActions">
      <button
        type="button"
        className="deleteBtn"
        onClick={() => handleStatusChange("denied")}
        disabled={isActionLoading}
      >
        {isActionLoading ? "Processing..." : "Deny"}
      </button>
      <button
        type="button"
        className="submitBtn"
        onClick={() => handleStatusChange("approved")}
        disabled={isActionLoading}
      >
        {isActionLoading ? "Processing..." : "Approve"}
      </button>
    </div>
  ) : null;

  // Header + status
  const baseForTitle = detailedRequest || request;
  const statusLabel = baseForTitle?.status
    ? String(baseForTitle.status).replace(/_/g, " ")
    : null;
  const statusClass = baseForTitle?.status
    ? `status-${String(baseForTitle.status).replace(/_/g, "-")}`
    : "status-unknown";
  const modalTitle = baseForTitle
    ? `${
        baseForTitle.is_holiday_request
          ? "Holiday Date Change"
          : baseForTitle.time_off_type_name ?? "Time Off"
      } - ${[baseForTitle.first_name, baseForTitle.last_name]
        .filter(Boolean)
        .join(" ")}`
    : "Request Information (Office)";

  // Derived balance numbers
  const allocated = balanceMetrics?.allocated ?? balanceMetrics?.balance;
  const used = balanceMetrics?.used;
  const requestedDays = detailedRequest?.requested_days;

  const availableDays =
    typeof allocated === "number" && typeof used === "number"
      ? allocated - used
      : null;
  const remainingDays =
    typeof availableDays === "number" && typeof requestedDays === "number"
      ? availableDays - requestedDays
      : typeof availableDays === "number"
      ? availableDays
      : null;
  const remainingClass =
    typeof remainingDays === "number"
      ? remainingDays < 0
        ? "negative"
        : remainingDays > 0
        ? "positive"
        : "zero"
      : "unknown";

  const isHoliday = detailedRequest?.is_holiday_request === true;

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      footer={footer}
      headerExtras={
        statusLabel ? (
          <span className={`statusBadge ${statusClass}`}>{statusLabel}</span>
        ) : null
      }
    >
      {detailedRequest ? (
        <div className="formContainer">
          <div className="formSection">
            <div className="formRow datesRow">
              <div className="formGroup">
                <label>Request Date</label>
                <p className="staticValue">
                  {formatDate(detailedRequest.request_date)}
                </p>
                {detailedRequest.client_approval && (
                  <div className="inlineActions">
                    <button
                      className="submitBtn attachmentBtn"
                      onClick={() => {
                        let url = detailedRequest.client_approval;
                        if (url && !url.startsWith("http")) {
                          url = `http://localhost:4000${url}`;
                        }
                        window.open(url, "_blank");
                      }}
                    >
                      View Evidence
                    </button>
                  </div>
                )}
              </div>
              <div className="dateGroup">
                {!isHoliday ? (
                  <div className="formRow">
                    <div className="formGroup">
                      <label>Start Date</label>
                      <p className="staticValue">
                        {formatDate(detailedRequest.start_date)}
                      </p>
                    </div>
                    <div className="formGroup">
                      <label>End Date</label>
                      <p className="staticValue">
                        {formatDate(detailedRequest.end_date)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="formRow">
                    <div className="formGroup">
                      <label>Original Holiday</label>
                      <p className="staticValue">
                        <strong>
                          {detailedRequest.user_holiday_name ||
                            detailedRequest.holiday_name ||
                            "—"}
                        </strong>{" "}
                        {formatDate(
                          detailedRequest.original_date ||
                            detailedRequest.original_holiday_date
                        )}
                      </p>
                    </div>
                    <div className="formGroup" style={{ marginTop: 8 }}>
                      <label>Holiday Change</label>
                      <p className="staticValue">
                        Change to: {formatDate(detailedRequest.start_date)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {!isHoliday && (
            <div className="formSection">
              <h3 className="sectionTitle">Balance Summary</h3>
              {isBalanceLoading ? (
                <div style={{ padding: 16 }}>
                  <GlobalLoader text="Loading balance..." />
                </div>
              ) : (
                <div className="days-summary-box">
                  <div className="days-summary-row">
                    <span className="days-summary-label">Assigned (Year):</span>
                    <span className="days-summary-value">
                      {typeof allocated === "number" ? allocated : "N/A"}
                    </span>
                  </div>
                  <div className="days-summary-row">
                    <span className="days-summary-label">Available:</span>
                    <span className="days-summary-value">
                      {typeof availableDays === "number" ? availableDays : "N/A"}
                    </span>
                  </div>
                  <div className="days-summary-row">
                    <span className="days-summary-label">Requested (This):</span>
                    <span className="days-summary-value">
                      {typeof requestedDays === "number" ? requestedDays : "N/A"}
                    </span>
                  </div>
                  <hr />
                  <div className="days-summary-row">
                    <span className="days-summary-label">
                      Remaining after request:
                    </span>
                    <span
                      className={`days-summary-value remainingValue ${remainingClass}`}
                    >
                      {typeof remainingDays === "number" ? remainingDays : "N/A"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </ModalLayout>
  );
}
