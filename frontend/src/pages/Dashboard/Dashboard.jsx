
import { useState, useEffect } from "react";
import "./Dashboard.css";
import {
  User,
  Home,
  Office,
  Country,
  Request,
  Balance,
  BalanceAccess as BalanceIcon,
  Logout,
} from "../../assets/accessIcons";
import Users from "../../components/user/Users";
import Offices from "../../components/office/Offices";
import Countries from "../../components/country/Countries";
import BalanceAccess from "../../components/Balances/BalanceAccess";

import UserBalance from "../../components/Balances/UserBalance";
import UserHolidays from "../../components/user/UserHolidays";
import TimeOffRequests from "../../components/timeoff/TimeOffRequests";
import OfficeRequests from "../../components/timeoff/OfficeRequests";
import { showSuccess, showConfirm } from "../../services/alerts";
import AdminHome from "./AdminHome";
import OfficeHome from "./OfficeHome";
import EmployeeHome from "./EmployeeHome";
import GlobalLoader from "../../components/shared/GlobalLoader";

export default function Dashboard({ user, onLogout }) {
  const { first_name, role_name } = user;
  const [activeView, setActiveView] = useState("Home");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);

  const handleLogout = async () => {
    const confirmed = await showConfirm({
      title: "Logout",
      text: "Are you sure you want to logout?",
      confirmButtonText: "Logout",
      confirmButtonColor: "#808080",
      icon: "question",
    });
    if (confirmed) {
      showSuccess("Logout successful. See you soon!");
      onLogout();
    }
  };

  useEffect(() => {
    const handleResize = () => {
      setIsCollapsed(window.innerWidth <= 768);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    let timer = setTimeout(() => setBootLoading(false), 600);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (window.innerWidth <= 768) {
      root.style.setProperty("--sidebar-width", "60px");
    } else if (isCollapsed) {
      root.style.setProperty("--sidebar-width", "80px");
    } else {
      if (window.innerWidth <= 1024) {
        root.style.setProperty("--sidebar-width", "200px");
      } else if (window.innerWidth <= 1440) {
        root.style.setProperty("--sidebar-width", "250px");
      } else if (window.innerWidth <= 2559) {
        root.style.setProperty("--sidebar-width", "220px");
      } else {
        root.style.setProperty("--sidebar-width", "240px");
      }
    }
  }, [isCollapsed]);

  const accessConfig = {
    admin: [
      { label: "Home", icon: <Home /> },
      { label: "Employees", icon: <User /> },
      { label: "Offices", icon: <Office /> },
      { label: "Countries", icon: <Country /> },
    ],
    office: [
      { label: "Home", icon: <Home /> },
      { label: "Employees", icon: <User /> },
      { label: "Requests", icon: <Request /> },
    ],
    employee: [
      { label: "Home", icon: <Home /> },
      { label: "Requests", icon: <Request /> },
      { label: "Balance", icon: <BalanceIcon /> },
      { label: "Holidays", icon: <Balance /> },
    ],
  };
  const accessList = (accessConfig[role_name] || []).map(({ label, icon }) => (
    <li
      key={label}
      className={`accessElement ${activeView === label ? "active" : ""}`}
      onClick={() => setActiveView(label)}
      title={isCollapsed ? label : ""}
      data-tooltip={isCollapsed ? label : undefined}
      data-tooltip-pos={isCollapsed ? "bottom" : undefined}
    >
      {icon}
      {!isCollapsed && <span className="accessLabel">{label}</span>}
    </li>
  ));

  const componentMap = {
    Home:
      role_name === "admin" ? (
        <AdminHome />
      ) : role_name === "office" ? (
        <OfficeHome officeId={user.office_id} countryId={user.country_id} />
      ) : (
        <EmployeeHome user={user} />
      ),
    Employees: (
      <Users onBalanceAccess={(userId) => setActiveView(`Balance-${userId}`)} />
    ),
    Offices: <Offices role={role_name} />,
    Countries: <Countries role={role_name} />,
    Requests:
      role_name === "office" ? (
        <OfficeRequests officeId={user.office_id} user={user} />
      ) : (
        <TimeOffRequests user={user} />
      ),
    Balance: <UserBalance user={user} />,
    Holidays: <UserHolidays user={user} />,
  };

  let displayTitle = activeView;
  if (activeView.startsWith("Balance-")) {
    const userId = activeView.split("-").slice(1).join("-");
    componentMap[activeView] = (
      <BalanceAccess
        userId={userId}
        onBack={() => setActiveView("Employees")}
      />
    );
    displayTitle = "Balance Management";
  }

  if (bootLoading) {
    return <GlobalLoader text="Preparing dashboard..." />;
  }

  return (
    <div className="baseLayout" id="baseLayout">
      <header className="headerBase" id="headerBase">
        <div className="headerUserInfo" id="headerUserInfo">
          <User />
          <label className="userLabel">Hi, {first_name}</label>
          <button
            className="logoutBtn"
            onClick={handleLogout}
            title="Logout"
            data-tooltip="Logout"
            data-tooltip-pos="bottom"
          >
            <Logout />
          </button>
        </div>
        <div className="headerInfo" id="headerInfo">
          <img className="headerLogo" src="/logotipoblue.png" alt="Logo Blue" />
          <h2 className="headertitle">{displayTitle}</h2>
        </div>
      </header>

      <div className="contentGrid">
        <aside
          className={`sideMain ${isCollapsed ? "collapsed" : ""}`}
          id="sideMain"
        >
          <ul className="accessList" id="accessList">
            {accessList}
          </ul>
        </aside>

        <main className="layoutMain" id="layoutMain">
          <div className="mainContent">{componentMap[activeView]}</div>
        </main>
      </div>
    </div>
  );
}
