import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { useEffect, useState, useCallback } from "react";
import Login from "./pages/Login/Login";
import DashboardLayout from "./pages/Dashboard/Dashboard";
import ChangePasswordModal from "./components/ChangePasswordModal";
import { setLogoutCallback } from "./services/api";
import Swal from "sweetalert2";

function App() {
  // Session state
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem("user");
    return savedUser ? JSON.parse(savedUser) : null;
  });
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  // Alerts 
  const showError = useCallback((message) => {
    Swal.fire({
      toast: true,
      position: "bottom-end",
      icon: "error",
      title: message,
      showConfirmButton: false,
      timer: 2000,
      timerProgressBar: true,
    });
  }, []);

  // Auth: login
  const login = useCallback((userData) => {
    setUser(userData);
    // Force password change when temporary
    if (userData.is_temp_password) {
      setShowPasswordModal(true);
    }
  }, []);

  // Auth: logout
  const logout = useCallback(
    (showAlert = true) => {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      setUser(null);

      if (showAlert) {
        showError("Your session has expired. Please login again.");
      }
    },
    [showError]
  );

  // Token: validate
  const validateToken = useCallback(async () => {
    const token = localStorage.getItem("token");

    if (!token) {
      return false;
    }

    try {
      const response = await fetch("http://localhost:4000/roles", {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      return response.ok;
    } catch (error) {
      console.log("Token validation error:", error);
      return false;
    }
  }, []);

  // Token: boot check on app load
  useEffect(() => {
    const checkToken = async () => {
      if (user) {
        const isValid = await validateToken();
        if (!isValid) {
          console.log("Token validation failed on app load, logging out");
          const token = localStorage.getItem("token");
          if (token) {
            showError("Your previous session has expired. Please login again.");
          }
          logout(false);
        }
      }
    };

    checkToken();
  }, [user, validateToken, showError, logout]);

  // Manual logout (Dashboard button)
  const handleManualLogout = () => {
    logout(false); // Don't show alert for manual logout
  };

  // Hook API service to trigger automatic logout
  useEffect(() => {
    setLogoutCallback(logout);
  }, [logout]);

  // Password change completion
  const handlePasswordChanged = useCallback((updatedUser) => {
    setUser(updatedUser);
    setShowPasswordModal(false);
  }, []);

  return (
    <Router>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/dashboard/home" replace />
            ) : (
              <Login onLogin={login} />
            )
          }
        />

        <Route
          path="/dashboard/*"
          element={
            user ? (
              <DashboardLayout user={user} onLogout={handleManualLogout} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      <ChangePasswordModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        user={user}
        onPasswordChanged={handlePasswordChanged}
      />
    </Router>
  );
}

export default App;
