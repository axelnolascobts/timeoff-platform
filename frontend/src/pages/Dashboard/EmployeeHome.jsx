import { useEffect, useMemo, useState } from "react";
import {
  getUserTimeOffRequests,
  getHolidaysByCountry,
} from "../../services/api";
import { LoaderIcon } from "../../assets/accessIcons";

export default function EmployeeHome({ user }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [approvedUpcoming, setApprovedUpcoming] = useState([]);
  const [upcomingHolidays, setUpcomingHolidays] = useState([]);
  const [recentRequests, setRecentRequests] = useState([]);
  const [expandApproved, setExpandApproved] = useState(false);
  const [expandHolidays, setExpandHolidays] = useState(false);
  const [expandRecent, setExpandRecent] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (!user?.id) return;
  const token = localStorage.getItem("token");
  if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const start = new Date();
        const end = new Date();
        end.setDate(end.getDate() + 60);

        const fetchUpcomingHolidays = async () => {
          const year = start.getFullYear();
          const nextYear = end.getFullYear();
          const [h1, h2] = await Promise.all([
            getHolidaysByCountry(user.country_id, year),
            year !== nextYear
              ? getHolidaysByCountry(user.country_id, nextYear)
              : Promise.resolve([]),
          ]);
          return [
            ...(Array.isArray(h1) ? h1 : []),
            ...(Array.isArray(h2) ? h2 : []),
          ];
        };

        const [requests, holidays] = await Promise.all([
          getUserTimeOffRequests(user.id),
          fetchUpcomingHolidays(),
        ]);

        if (!mounted) return;
        const allRequests = Array.isArray(requests) ? requests : [];
        const visibleRequests = allRequests.filter(
          (r) => r.is_holiday_request !== true
        );
        const approvedFull = visibleRequests
          .filter((r) => String(r.status) === "approved")
          .filter((r) => new Date(r.start_date) >= start)
          .sort((a, b) => new Date(a.start_date) - new Date(b.start_date));
        setApprovedUpcoming(approvedFull);

        const recentFull = [...visibleRequests].sort(
          (a, b) => new Date(b.request_date) - new Date(a.request_date)
        );
        setRecentRequests(recentFull);

        const holidayList = Array.isArray(holidays) ? holidays : [];
        const normalizedHFull = holidayList
          .map((h) => ({
            name: h.name || h.holiday_name || "Holiday",
            date: new Date(h.display_date || h.date || h.holiday_date),
          }))
          .filter((h) => h.date >= start && h.date <= end)
          .sort((a, b) => a.date - b.date);
        setUpcomingHolidays(normalizedHFull);
      } catch (e) {
        if (!mounted) return;
        setError(e?.message || "Failed to load your overview");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [user]);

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

  if (loading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading your upcoming items...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <section className="functionsBar functionsBar--header">
        <div className="headerInfo headerInfo--padded">
          <h2 className="pageTitle">Your Overview</h2>
        </div>
      </section>

      {error ? (
        <div className="no-data u-pad-16">
          <h3>{error}</h3>
        </div>
      ) : (
        <div className="dashboardCardsGrid employeeCardsGrid">
          <div className="userCard countryCard">
            <div className="countryMainInfo flex-col-start">
              <div className="cardHeader">
                <h3 className="countryName">Upcoming Approved Time Off</h3>
                {approvedUpcoming.length > 6 && (
                  <button
                    className="cardExpandBtn"
                    onClick={() => setExpandApproved((v) => !v)}
                  >
                    {expandApproved ? "Show less" : "Show more"}
                  </button>
                )}
              </div>
              <div
                className={`cardListGrid${expandApproved ? " expanded" : ""}`}
              >
                {approvedUpcoming.length === 0 ? (
                  <div className="cardListItem">
                    No approved time off scheduled
                  </div>
                ) : (
                  (expandApproved
                    ? approvedUpcoming
                    : approvedUpcoming.slice(0, 6)
                  ).map((r) => (
                    <div key={r.id} className="cardListItem">
                      <strong>{format.date(r.start_date)}</strong> —{" "}
                      {r.time_off_type_name} ({r.total_days} days)
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="userCard countryCard">
            <div className="countryMainInfo flex-col-start">
              <div className="cardHeader">
                <h3 className="countryName">Upcoming Holidays</h3>
                {upcomingHolidays.length > 6 && (
                  <button
                    className="cardExpandBtn"
                    onClick={() => setExpandHolidays((v) => !v)}
                  >
                    {expandHolidays ? "Show less" : "Show more"}
                  </button>
                )}
              </div>
              <div
                className={`cardListGrid${expandHolidays ? " expanded" : ""}`}
              >
                {upcomingHolidays.length === 0 ? (
                  <div className="cardListItem">
                    No holidays in the next 60 days
                  </div>
                ) : (
                  (expandHolidays
                    ? upcomingHolidays
                    : upcomingHolidays.slice(0, 6)
                  ).map((h, idx) => (
                    <div key={idx} className="cardListItem">
                      <strong>{format.date(h.date)}</strong> — {h.name}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="userCard countryCard">
            <div className="countryMainInfo flex-col-start">
              <div className="cardHeader">
                <h3 className="countryName">Recent Requests</h3>
                {recentRequests.length > 6 && (
                  <button
                    className="cardExpandBtn"
                    onClick={() => setExpandRecent((v) => !v)}
                  >
                    {expandRecent ? "Show less" : "Show more"}
                  </button>
                )}
              </div>
              <div className={`cardListGrid${expandRecent ? " expanded" : ""}`}>
                {recentRequests.length === 0 ? (
                  <div className="cardListItem">
                    You haven't created requests recently
                  </div>
                ) : (
                  (expandRecent
                    ? recentRequests
                    : recentRequests.slice(0, 6)
                  ).map((r) => (
                    <div key={r.id} className="cardListItem">
                      <strong>{format.date(r.request_date)}</strong> —{" "}
                      {r.time_off_type_name}
                      {r.status && (
                        <span
                          className={`statusBadge status-${String(
                            r.status
                          ).replace(/_/g, "-")} statusBadge--spaced`}
                        >
                          {String(r.status).replace(/_/g, " ")}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
