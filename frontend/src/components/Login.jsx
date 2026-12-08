import React, { useState } from "react";
import { FaUser, FaLock } from "react-icons/fa";
import { api } from "../api";
import "./Login.css";

const Login = ({ onLogin }) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await api.login(username, password);
      sessionStorage.setItem('sgcv-api-token', result.token);
      onLogin({
        id: result.user.id,
        email: result.user.email,
        name: result.user.nome,
        initials: result.user.nome.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase(),
        role: result.user.perfil === 'Direção' ? 'administradora' : result.user.perfil === 'Oficineiro' ? 'oficineiro' : 'saude',
        roleLabel: result.user.perfil,
      });
    } catch (submitError) {
      setError(submitError.message || 'E-mail ou senha inválidos.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-brand-panel" aria-label="SGCV">
        <a className="login-brand" href="#" aria-label="SGCV, início">
          <span className="login-brand-mark">S</span>
          <span className="login-brand-name">SGCV</span>
        </a>
        <div className="login-brand-message">
          <span className="login-eyebrow">SISTEMA DE GESTÃO</span>
          <h1>Convivência<br />que aproxima.</h1>
          <p>Centros, equipes e cuidado conectados em um só lugar.</p>
        </div>
        <div className="login-brand-footer">
          <span className="brand-status-dot" />
          <span>Sistema de Gestão de Centros de Convivência</span>
        </div>
      </section>

      <section className="login-content">
        <form className="login-form" onSubmit={handleSubmit}>
          <header className="login-heading">
            <span className="login-eyebrow">BEM-VINDO(A)</span>
            <h2>Acesse sua conta</h2>
            <p>Entre com seu e-mail e senha cadastrados.</p>
          </header>

          <label className="login-field">
            <span>E-mail</span>
            <span className="login-input-wrap">
              <FaUser className="login-field-icon" aria-hidden="true" />
              <input
                type="email"
                placeholder="nome@sgcv.org.br"
                autoComplete="username"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </span>
          </label>

          <label className="login-field">
            <span>Senha</span>
            <span className="login-input-wrap">
              <FaLock className="login-field-icon" aria-hidden="true" />
              <input
                type="password"
                placeholder="Digite sua senha"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </span>
          </label>

          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="login-submit" type="submit" disabled={loading}>{loading ? 'Entrando...' : 'Entrar'}</button>

          <p className="login-help">Precisa de acesso? Solicite uma conta à Direção do centro.</p>
        </form>
      </section>
    </main>
  );
};

export default Login;