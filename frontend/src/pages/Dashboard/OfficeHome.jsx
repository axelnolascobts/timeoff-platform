import { useEffect, useMemo, useState } from "react";
import { getUsers, getHolidaysByCountry, getOfficeRequests } from "../../services/api";
import { LoaderIcon } from "../../assets/accessIcons";

// Centralized in services/api

export default function OfficeHome({ officeId, countryId }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [employeeCount, setEmployeeCount] = useState(0);
  const [openRequests, setOpenRequests] = useState(0);
  const [upcomingHolidays, setUpcomingHolidays] = useState([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const token = localStorage.getItem("token");
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const usersPromise = getUsers({ office: officeId });
        const openPromise = getOfficeRequests(officeId, {
          status: "requested,in_review",
        }).then((list) => (Array.isArray(list) ? list.length : 0));
        const start = new Date();
        const end = new Date();
        end.setDate(end.getDate() + 30);
        const holidaysPromise = (async () => {
          const year = start.getFullYear();
          const nextYear = end.getFullYear();
          const [h1, h2] = await Promise.all([
            getHolidaysByCountry(countryId, year),
            year !== nextYear
              ? getHolidaysByCountry(countryId, nextYear)
              : Promise.resolve([]),
          ]);
          return [
            ...(Array.isArray(h1) ? h1 : []),
            ...(Array.isArray(h2) ? h2 : []),
          ];
        })();

        const [users, openC, holidays] = await Promise.all([
          usersPromise,
          openPromise,
          holidaysPromise,
        ]);

        if (!mounted) return;
        setEmployeeCount(Array.isArray(users) ? users.length : 0);
        setOpenRequests(openC || 0);
        const list = Array.isArray(holidays) ? holidays : [];
        const normalized = list
          .map((h) => ({
            name: h.name || h.holiday_name || "Holiday",
            date: new Date(h.display_date || h.date || h.holiday_date),
          }))
          .filter((h) => h.date >= start && h.date <= end)
          .sort((a, b) => a.date - b.date)
          .slice(0, 5);
        setUpcomingHolidays(normalized);
      } catch (e) {
        if (!mounted) return;
        setError(e?.message || "Failed to load office overview");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    if (officeId && countryId) load();
    return () => {
      mounted = false;
    };
  }, [officeId, countryId]);

  const stats = useMemo(
    () => [
      { label: "Employees", value: employeeCount },
      { label: "Open Requests", value: openRequests },
    ],
    [employeeCount, openRequests]
  );

  const formatDate = (d) =>
    new Date(d).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

  if (loading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading metrics...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="contentMain">
      <section className="functionsBar functionsBar--header">
        <div className="headerInfo headerInfo--padded">
          <h2 className="pageTitle">Office Overview</h2>
        </div>
      </section>
      {error ? (
        <div className="no-data u-pad-16">
          <h3>{error}</h3>
        </div>
      ) : (
        <>
          <div className="dashboardStatsGrid">
            {stats.map((s) => (
              <div key={s.label} className="statCard">
                <div className="statValue">{s.value}</div>
                <div className="statLabel">{s.label}</div>
              </div>
            ))}
          </div>

          <div className="listGrid mt-16">
            <div className="userCard countryCard">
              <div className="countryMainInfo align-start">
                <h3 className="countryName">Upcoming Holidays</h3>
                <div className="countryOfficesHorizontal flex-col-start">
                  {upcomingHolidays.length === 0 ? (
                    <p className="officesListHorizontal">
                      No holidays in the next 30 days
                    </p>
                  ) : (
                    upcomingHolidays.map((h, idx) => (
                      <p key={idx} className="officesListHorizontal">
                        <strong>{formatDate(h.date)}</strong> — {h.name}
                      </p>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
