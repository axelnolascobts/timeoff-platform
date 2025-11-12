import ModalLayout from "../shared/ModalLayout";

export default function RequestInfoModal({ isOpen, onClose, request }) {
  if (!request) return null;

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // Title and status
  const modalTitle = request.time_off_type_name || "Request Information";
  const statusLabel = request.status
    ? String(request.status).replace(/_/g, " ")
    : null;
  const statusClass = request.status
    ? `status-${String(request.status).replace(/_/g, "-")}`
    : "status-unknown";

  // Open attachment
  const openEvidence = (url) => {
    try {
      window.open(url, "_blank");
    } catch {
      alert("Unable to open the evidence. Please check the URL or server configuration.");
    }
  };

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      headerExtras={statusLabel ? (
        <span className={`statusBadge ${statusClass}`}>{statusLabel}</span>
      ) : null}
    >
      <div className="formContainer">
        <div className="formSection">
          <div className="formRow datesRow">
            <div className="formGroup">
              <div className="formRow">
                <div className="formGroup">
                  <label>Request Date</label>
                  <p className="staticValue">{formatDate(request.request_date)}</p>
                </div>
                <div className="formGroup">
                  <label>Requested Days</label>
                  <p className="staticValue">{request.total_days} days</p>
                </div>
              </div>
              {request.client_approval && (
                <div className="inlineActions">
                  <button
                    className="submitBtn attachmentBtn"
                    onClick={() => {
                      let url = request.client_approval;
                      if (url && !url.startsWith("http")) {
                        url = `http://localhost:4000${url}`;
                      }
                      openEvidence(url);
                    }}
                  >View Evidence</button>
                </div>
              )}
            </div>
            <div className="dateGroup">
              <div className="formRow">
                <div className="formGroup">
                  <label>Start Date</label>
                  <p className="staticValue">{formatDate(request.start_date)}</p>
                </div>
                <div className="formGroup">
                  <label>End Date</label>
                  <p className="staticValue">{formatDate(request.end_date)}</p>
                </div>
              </div>
              {request.reason && (
                <div className="formGroup" style={{ marginTop: 8 }}>
                  <label>Reason</label>
                  <p className="staticValue" style={{ whiteSpace: 'pre-wrap' }}>{request.reason}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalLayout>
  );
}
