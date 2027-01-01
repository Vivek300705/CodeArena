import { api } from './api.js';
import { useAuthStore } from '../store/useAuthStore.js';

export const authService = {
  login: async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },
  checkUsername: async (username) => {
    try {
      const response = await api.get(`/auth/check-username?username=${encodeURIComponent(username)}`);
      return response.data;
    } catch(e) {
      if(e.response && e.response.status === 404) return { available: true }; // Fallback
      throw e;
    }
  },
  register: async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },
  socialLogin: async (idToken) => {
    const response = await api.post('/auth/social-login', { idToken });
    return response.data;
  },
  getProfile: async () => {
    const response = await api.get('/auth/profile');
    return response.data;
  },
  forgotPassword: async (email) => {
    const response = await api.post('/auth/forgotpassword', { email });
    return response.data;
  },
  resetPassword: async (token, password) => {
    const response = await api.put(`/auth/resetpassword/${token}`, { password });
    return response.data;
  },
  logout: () => {
    const { refreshToken, logout } = useAuthStore.getState();
    logout();
    // Leaving must work offline too; an unrevoked token still expires within 7 days.
    if (refreshToken) api.post('/auth/logout', { refreshToken }).catch(() => {});
  }
};
