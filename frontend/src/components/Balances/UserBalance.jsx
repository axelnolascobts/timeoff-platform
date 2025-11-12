import { useState, useEffect, useMemo } from "react";
import { showError } from "../../services/alerts";
import { getUserTimeoffBalances } from "../../services/api";
import { LoaderIcon } from "../../assets/accessIcons";
import Pagination from "../shared/Pagination";


export default function UserBalance({ user }) {
  const [balances, setBalances] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Pagination over balances 
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const totalItems = balances.length;
  const paginatedBalances = useMemo(() => {
    const start = (page - 1) * pageSize;
    return balances.slice(start, start + pageSize);
  }, [balances, page]);
  useEffect(() => {
    setPage(1);
  }, [balances.length]);

  useEffect(() => {
    // Load balances for the logged-in user when `user.id` becomes available
    const loadBalances = async () => {
      setIsLoading(true);
      try {
        const balanceData = await getUserTimeoffBalances(user.id);
        setBalances(balanceData || []);
      } catch (error) {
        console.error("Error loading balances:", error);
        showError("Error loading balances: " + error.message);
        setBalances([]);
      } finally {
        setIsLoading(false);
      }
    };

    if (user?.id) {
      loadBalances();
    }
  }, [user]);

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
    <div className="contentMain balance-view">
      <div className="pageHeader">
        <div className="headerInfo">
          <h2 className="pageTitle">
            My Time Off Balance Summary - {new Date().getFullYear()}
          </h2>
        </div>
      </div>
      
      <section className="listResults">
        {balances.length === 0 ? (
          <div className="no-data">
            <p>No balance data found for your account</p>
            <p>
              Balances are automatically calculated based on policies and your
              profile information. Please contact HR if this seems incorrect.
            </p>
          </div>
        ) : (
          <>
            <div className="listResultsContainer">
              <div className="balance-grid">
                {paginatedBalances.map((balance, index) => {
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
                        <span>
                          {balance.allocated ?? balance.balance ?? 0} days
                        </span>
                      </div>
                      <div className="balance-row">
                        <span>Pending:</span>
                        <span>{balance.pending ?? 0} days</span>
                      </div>
                      <div className="balance-row">
                        <span>Used:</span>
                        <span>{balance.used ?? 0} days</span>
                      </div>
                      <div className="balance-row total">
                        <span>Remaining:</span>
                        <span
                          className={
                            (balance.remaining ?? balance.available_days) < 0
                              ? "negative"
                              : ""
                          }
                        >
                          {balance.remaining ?? balance.available_days ?? 0}{" "}
                          days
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
    </div>
  );
}
