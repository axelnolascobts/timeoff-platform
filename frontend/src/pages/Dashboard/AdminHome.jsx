import { useEffect, useState, useMemo } from "react";
import {
  getUsers,
  getOffices,
  getCountries,
  getHolidaysByCountry,
} from "../../services/api";
import { LoaderIcon } from "../../assets/accessIcons";

export default function AdminHome() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ users: 0, offices: 0, countries: 0 });
  const [upcomingHolidays, setUpcomingHolidays] = useState([]);
  const [expandHolidays, setExpandHolidays] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [usersRes, officesRes, countriesRes] = await Promise.all([
          getUsers(),
          getOffices(),
          getCountries(),
        ]);
        if (!mounted) return;
        const usersCount = Array.isArray(usersRes) ? usersRes.length : 0;
        const officesCount = Array.isArray(officesRes) ? officesRes.length : 0;
        const countriesArray = Array.isArray(countriesRes) ? countriesRes : [];
        const countriesCount = countriesArray.length;
        setStats({
          users: usersCount,
          offices: officesCount,
          countries: countriesCount,
        });

        const start = new Date();
        const end = new Date();
        end.setDate(end.getDate() + 60);
        const year = start.getFullYear();
        const nextYear = end.getFullYear();
        const selectedCountries = countriesArray.slice(0, 3);
        const holidayPromises = selectedCountries.map(async (c) => {
          const [h1, h2] = await Promise.all([
            getHolidaysByCountry(c.id, year),
            year !== nextYear
              ? getHolidaysByCountry(c.id, nextYear)
              : Promise.resolve([]),
          ]);
          const merged = [
            ...(Array.isArray(h1) ? h1 : []),
            ...(Array.isArray(h2) ? h2 : []),
          ];
          return merged
            .map((h) => ({
              name: h.name || h.holiday_name || "Holiday",
              date: new Date(h.display_date || h.date || h.holiday_date),
              country: c.name,
            }))
            .filter((h) => h.date >= start && h.date <= end);
        });
        const perCountry = await Promise.all(holidayPromises);
        const allUpcoming = perCountry.flat().sort((a, b) => a.date - b.date);
        setUpcomingHolidays(allUpcoming);
      } catch (e) {
        if (!mounted) return;
        setError(e?.message || "Failed to load admin overview");
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const cards = useMemo(
    () => [
      { label: "Employees", value: stats.users },
      { label: "Offices", value: stats.offices },
      { label: "Countries", value: stats.countries },
    ],
    [stats]
  );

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
          <h2 className="pageTitle">Admin Overview</h2>
        </div>
      </section>
      {error ? (
        <div className="no-data u-pad-16">
          <h3>{error}</h3>
        </div>
      ) : (
        <>
          <div className="dashboardStatsGrid">
            {cards.map((c) => (
              <div key={c.label} className="statCard">
                <div className="statValue">{c.value}</div>
                <div className="statLabel">{c.label}</div>
              </div>
            ))}
          </div>

          <div className="userCard countryCard mt-16">
            <div className="countryMainInfo flex-col-start">
              <div className="cardHeader">
                <h3 className="countryName">
                  Some Upcoming Holidays 
                </h3>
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
                    <div key={`${h.country}-${idx}`} className="cardListItem">
                      <strong>
                        {h.date.toLocaleDateString("en-US", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </strong>
                      {" — "}
                      {h.name}{" "}
                      <span className="text-muted">({h.country})</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
