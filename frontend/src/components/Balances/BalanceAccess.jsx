import { useState, useEffect, Suspense, lazy } from "react";
import { showError } from "../../services/alerts";
import { getUserTimeoffBalances } from "../../services/api";
import { ArrowLeft, Plus, LoaderIcon } from "../../assets/accessIcons";
import Pagination from "../shared/Pagination";
import GlobalLoader from "../shared/GlobalLoader";

const AdditionalDaysModal = lazy(() => import("./AdditionalDaysModal"));

// Admin view for inspecting another user's time-off balances.
export default function BalanceAccess({ userId, onBack }) {
  const [user, setUser] = useState(null);
  const [balances, setBalances] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdditionalDaysModalOpen, setIsAdditionalDaysModalOpen] =
    useState(false);
  const [isModalLoading, setIsModalLoading] = useState(false);

  useEffect(() => {
    // Load user basic info 
    const loadUserData = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(`http://localhost:4000/users/${userId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        if (response.ok) {
          const userData = await response.json();
          setUser(userData);
        } else {
          showError("Error loading user data");
        }
      } catch (error) {
        console.error("Error loading user:", error);
        showError("Error loading user data");
      }
    };

    // Load all time-off balances for the given user id
    const loadBalances = async () => {
      setIsLoading(true);
      try {
        const balanceData = await getUserTimeoffBalances(userId);
        setBalances(balanceData || []);
      } catch (error) {
        console.error("Error loading balances:", error);
        showError("Error loading balances: " + error.message);
        setBalances([]);
      } finally {
        setIsLoading(false);
      }
    };

    loadUserData();
    loadBalances();
  }, [userId]);

  const refreshBalances = async () => {
    // Refresh balances after actions like adding days
    setIsLoading(true);
    try {
      const balanceData = await getUserTimeoffBalances(userId);
      setBalances(balanceData || []);
    } catch (error) {
      console.error("Error refreshing balances:", error);
      showError("Error refreshing balances: " + error.message);
      setBalances([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Group and consolidate balances by time_off_type_name.
  // Returns an array where each entry aggregates totals for a time-off type.
  const processBalances = (balances) => {
    const grouped = {};

    balances.forEach((balance) => {
      const key = balance.time_off_type_name;
      if (!grouped[key]) {
        grouped[key] = {
          time_off_type_name: balance.time_off_type_name,
          minimum_notice_days: balance.minimum_notice_days,
          total_assigned: 0,
          total_pending: 0,
          total_used: 0,
          remaining: 0,
          balances: [],
        };
      }

      // Accumulate totals - normalize to integers to avoid float display issues
      const allocated = Math.round(
        parseFloat(balance.allocated ?? balance.balance) || 0
      );
      const pending = Math.round(parseFloat(balance.pending ?? 0) || 0);
      const used = Math.round(parseFloat(balance.used ?? 0) || 0);
      const remaining = allocated - used - pending;

      grouped[key].total_assigned += allocated;
      grouped[key].total_pending += pending;
      grouped[key].total_used += used;
      grouped[key].remaining += remaining;
      grouped[key].balances.push(balance);
    });

    return Object.values(grouped);
  };

  const consolidatedBalances = processBalances(balances);

  // Pagination over consolidated balances
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalItems = consolidatedBalances.length;
  const paginatedConsolidated = (() => {
    const start = (page - 1) * pageSize;
    return consolidatedBalances.slice(start, start + pageSize);
  })();
  useEffect(() => {
    setPage(1);
  }, [balances.length]);

  if (isLoading) {
    return (
      <div className="contentMain">
        <div className="listResults">
          <div className="subtle-loader">
            <LoaderIcon />
            <span>Loading balance information...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="contentMain with-page-header">
      <div className="pageHeader">
        <button
          className="userAccessBtn backButton"
          onClick={onBack}
          title="Back to employees"
          aria-label="Back to employees"
          data-tooltip="Back to employees"
          data-tooltip-pos="bottom"
        >
          <ArrowLeft />
        </button>
        <div className="headerInfo">
          {user && (
            <>
              <h2 className="pageTitle">
                Time Off Balance Summary - {new Date().getFullYear()}
              </h2>
              <p className="userSubtitle">
                {user.first_name} {user.last_name}
              </p>
            </>
          )}
        </div>
        <div className="headerActions">
          <button
            className="newUserBtn"
            onClick={() => {
              // Show loader while modal code and content are prepared
              setIsModalLoading(true);
              setTimeout(() => {
                setIsAdditionalDaysModalOpen(true);
                setIsModalLoading(false);
              }, 400);
            }}
            title="Add additional days"
            aria-label="Add additional days"
            data-tooltip="Add additional days"
          >
            <Plus style={{ marginRight: "5px" }} />
            Add Days
          </button>
        </div>
      </div>

      <section className="listResults">
        {consolidatedBalances.length === 0 ? (
          <div className="no-data">
            <p>No balance data found for this user</p>
            <p>
              Balances are automatically calculated based on policies and user
              information.
            </p>
          </div>
        ) : (
          <>
            <div className="listResultsContainer">
              <div className="balance-grid">
                {paginatedConsolidated.map((balance, index) => {
                return (
                  <div
                    key={`${balance.time_off_type_name}-${index}`}
                    className="balance-card"
                  >
                    <div className="balance-card-header">
                      <h3>{balance.time_off_type_name}</h3>
                      <div className="minimum-notice-badge">
                        <span className="badge-label">Min. Notice</span>
                        <span className="badge-value">
                          {balance.minimum_notice_days} days
                        </span>
                      </div>
                    </div>
                    <div className="balance-details">
                      <div className="balance-row">
                        <span>Total Assigned:</span>
                        <span>{balance.total_assigned} days</span>
                      </div>
                      <div className="balance-row">
                        <span>Pending:</span>
                        <span>{balance.total_pending} days</span>
                      </div>
                      <div className="balance-row">
                        <span>Used:</span>
                        <span>{balance.total_used} days</span>
                      </div>
                      <div className="balance-row total">
                        <span>Remaining:</span>
                        <span
                          className={balance.remaining < 0 ? "negative" : ""}
                        >
                          {balance.remaining} days
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
            <div className="paginationContainer">
              <Pagination
                total={totalItems}
                page={page}
                pageSize={pageSize}
                onChange={setPage}
              />
            </div>
          </>
        )}
      </section>

      {isModalLoading && <GlobalLoader text="Loading additional days..." />}

      {isAdditionalDaysModalOpen && !isModalLoading && (
        <Suspense fallback={null}>
          <AdditionalDaysModal
            isOpen={isAdditionalDaysModalOpen}
            onClose={() => setIsAdditionalDaysModalOpen(false)}
            userId={userId}
            balances={balances}
            onBalanceUpdated={refreshBalances}
          />
        </Suspense>
      )}
    </div>
  );
}
