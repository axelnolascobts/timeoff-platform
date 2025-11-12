import { useEffect, useMemo, useState } from "react";
import ModalLayout from "../shared/ModalLayout";
import {
  getUserTimeOffRequests,
  getTimeOffRequestById,
} from "../../services/api";
import { showError } from "../../services/alerts";

// Approved requests history for a user
export default function UserRequestsHistoryModal({ isOpen, onClose, user }) {
  const [items, setItems] = useState([]);
  

  const title = useMemo(() => {
    const name = user
      ? `${user.first_name || ""} ${user.last_name || ""}`.trim()
      : "";
    return name ? `Approved Requests — ${name}` : "Approved Requests";
  }, [user]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!isOpen || !user?.id) return;
      
      try {
        const all = await getUserTimeOffRequests(user.id);
        const approved = (Array.isArray(all) ? all : []).filter(
          (r) => String(r.status) === "approved"
        );

        // get holiday-change requests 
        const detailed = await Promise.all(
          approved.map(async (r) => {
            if (r.is_holiday_request) {
              try {
                const d = await getTimeOffRequestById(r.id);
                return {
                  ...r,
                  original_holiday_date:
                    d?.original_holiday_date || d?.original_date || null,
                  holiday_name: d?.holiday_name || d?.user_holiday_name || null,
                };
              } catch {
                return r;
              }
            }
            return r;
          })
        );

  // Sort newest first
        detailed.sort((a, b) => {
          const da = new Date(a.request_date || a.start_date || 0).getTime();
          const db = new Date(b.request_date || b.start_date || 0).getTime();
          return db - da;
        });

        if (!mounted) return;
        setItems(detailed);
      } catch (e) {
        if (!mounted) return;
        showError(e?.message || "Failed to load requests history");
        setItems([]);
      } 
    };
    load();
    return () => {
      mounted = false;
    };
  }, [isOpen, user?.id]);

  const format = useMemo(
    () => ({
      date: (d) =>
        new Date(d).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        }),
    }),
    []
  );

  return (
    <ModalLayout
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="default"
    >
      {items.length === 0 ? (
        <div className="empty-state">
          <h3>No approved requests found</h3>
          <p>This user has no approved requests yet.</p>
        </div>
      ) : (
        <div className="historyList">
          {items.map((r) => {
            const isHolidayChange = !!r.is_holiday_request;
            const headerTitle = isHolidayChange
              ? r.holiday_name || "Holiday Date Change"
              : r.time_off_type_name || "Time Off";
            return (
              <div key={r.id} className="historyItem">
                <div className="historyItem__title">{headerTitle}</div>
                {isHolidayChange ? (
                  <div className="historyItem__desc">
                    {r.original_holiday_date ? (
                      <>
                        <strong>{format.date(r.original_holiday_date)}</strong>
                        {" → "}
                        <strong>{format.date(r.start_date)}</strong>
                      </>
                    ) : (
                      <>
                        Changed to <strong>{format.date(r.start_date)}</strong>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="historyItem__desc">
                    <strong>{format.date(r.start_date)}</strong>
                    {" → "}
                    <strong>{format.date(r.end_date)}</strong>
                    {typeof r.total_days === "number" && (
                      <span> ({r.total_days} days)</span>
                    )}
                  </div>
                )}

                <div className="historyItem__meta">
                  <div className="historyItem__metaItem">
                    <strong>Request Date:</strong> {format.date(r.request_date)}
                  </div>
                  {!isHolidayChange && r.reason && (
                    <div className="historyItem__metaItem">
                      <strong>Reason:</strong>{" "}
                      <span className="historyItem__reason">{r.reason}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </ModalLayout>
  );
}
