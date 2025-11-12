// Login page: authenticate and redirect to dashboard
import React, { useState, useCallback } from "react";
import { loginUser } from "../../services/api";
import { useNavigate } from "react-router-dom";
import { showSuccess, showError } from "../../services/alerts";
import "./Login.css";

export default function Login({ onLogin }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const sendLogin = async (e) => {
    e.preventDefault();
    try {
      const data = await loginUser(email, password);
      if (data.token) {
        localStorage.setItem("token", data.token);
      }
      if (data.user) {
        localStorage.setItem("user", JSON.stringify(data.user));
      }
      onLogin(data.user);
      showSuccess(`Welcome back, ${data.user.first_name}!`);
      navigate("/dashboard");
    } catch (err) {
      showError(err.message || "Login failed. Please try again.");
    }
  };

  return (
    <div id="loginBase" className="loginBase">
      <section id="loginSpace" className="loginSpace">
        <div id="infoSpace" className="infoSpace">
          <img className="formLogo" src="/logocircle.png" alt="Logo Blue" />
          <label htmlFor="">
            Welcome to <br></br> Blue Trail Software!
          </label>
        </div>

        <form className="loginForm" onSubmit={sendLogin}>
          <label className="labelText" htmlFor="">
            {" "}
            Time-Off Manager
          </label>
          <div className="inputSpace">
            <label htmlFor="userEmail" className="loginLabel">
              Email:
            </label>
            <input
              id="userEmail"
              type="email"
              value={email}
              placeholder="user@example.com"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="inputSpace">
            <label htmlFor="userPassword" className="loginLabel">
              Password:
            </label>
            <input
              id="userPassword"
              type="password"
              value={password}
              placeholder="***"
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit">Login</button>
        </form>
      </section>
    </div>
  );
}
