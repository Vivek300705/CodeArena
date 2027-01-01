import axios from 'axios';
import { useAuthStore } from '../store/useAuthStore.js';
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Logins last 15 minutes, so renew them quietly. Requests failing together share one renewal.
let renewal = null;
const renewToken = () => {
  renewal ??= axios
    .post(`${API_URL}/auth/refresh`, { refreshToken: useAuthStore.getState().refreshToken })
    .then((res) => useAuthStore.getState().setToken(res.data.accessToken))
    .finally(() => { renewal = null; });
  return renewal;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    // A 401 from the login pages means wrong details, not an expired session.
    if (response?.status !== 401 || config.url.startsWith('/auth/')) return Promise.reject(error);

    const { refreshToken, setSessionExpired, logout } = useAuthStore.getState();
    if (refreshToken && !config.renewed) {
      try {
        await renewToken();
      } catch (renewError) {
        // The server being unreachable or busy is no reason to log anyone out.
        if (![400, 401, 403].includes(renewError.response?.status)) return Promise.reject(error);
        setSessionExpired(true);
        logout();
        return Promise.reject(error);
      }
      return api({ ...config, renewed: true });
    }

    if (useAuthStore.getState().isAuthenticated) setSessionExpired(true);
    logout();
    return Promise.reject(error);
  }
);
