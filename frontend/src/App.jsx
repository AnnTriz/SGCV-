import React, { useState } from "react";
import Login from "./components/Login";
import Home from "./Screens/Home";

const SESSION_KEY = "sgcv-api-user";

function restoreSession() {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    const token = sessionStorage.getItem('sgcv-api-token');
    return stored && token ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(restoreSession);

  function handleLogin(authenticatedUser) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(authenticatedUser));
    setUser(authenticatedUser);
  }

  function handleLogout() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem('sgcv-api-token');
    setUser(null);
  }

  return user
    ? <Home user={user} onLogout={handleLogout} />
    : <Login onLogin={handleLogin} />;
}