const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export function getToken() {
  return sessionStorage.getItem('sgcv-api-token') || '';
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_URL}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
  return data;
}

export const api = {
  login: (email, senha) => request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, senha }) }),
  me: () => request('/api/usuarios/me'),
  users: {
    list: () => request('/api/usuarios'),
    create: (payload) => request('/api/usuarios', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id, payload) => request(`/api/usuarios/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  },
  idosos: {
    list: (params = '') => request(`/api/idosos${params}`),
    get: (id) => request(`/api/idosos/${id}`),
    create: (payload) => request('/api/idosos', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id, payload) => request(`/api/idosos/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    historico: (id) => request(`/api/idosos/${id}/historico`),
    resumo: (id, mes) => request(`/api/idosos/${id}/resumo/${mes}`),
  },
  oficinas: {
    list: () => request('/api/oficinas'),
    create: (payload) => request('/api/oficinas', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id, payload) => request(`/api/oficinas/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    frequencias: (id, data) => request(`/api/oficinas/${id}/frequencias${data ? `?data=${encodeURIComponent(data)}` : ''}`),
  },
  inscricoes: {
    list: () => request('/api/inscricoes'),
    create: (payload) => request('/api/inscricoes', { method: 'POST', body: JSON.stringify(payload) }),
    cancelar: (id) => request(`/api/inscricoes/${id}/cancelar`, { method: 'PATCH' }),
  },
  frequencias: {
    list: (params = '') => request(`/api/frequencias${params}`),
    create: (payload) => request('/api/frequencias', { method: 'POST', body: JSON.stringify(payload) }),
  },
  ocorrencias: {
    list: () => request('/api/ocorrencias'),
    create: (payload) => request('/api/ocorrencias', { method: 'POST', body: JSON.stringify(payload) }),
    providencia: (id, payload) => request(`/api/ocorrencias/${id}/providencias`, { method: 'POST', body: JSON.stringify(payload) }),
  },
  comunicacoes: {
    list: () => request('/api/comunicacoes'),
    create: (payload) => request('/api/comunicacoes', { method: 'POST', body: JSON.stringify(payload) }),
  },
  eventos: {
    list: (mes = '') => request(`/api/eventos${mes ? `?mes=${encodeURIComponent(mes)}` : ''}`),
    create: (payload) => request('/api/eventos', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id, payload) => request(`/api/eventos/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  },
  painel: () => request('/api/painel'),
  limiteFaltas: () => request('/api/configuracoes/faltas'),
  configurarFaltas: (limite) => request('/api/configuracoes/faltas', { method: 'PUT', body: JSON.stringify({ limite }) }),
};
