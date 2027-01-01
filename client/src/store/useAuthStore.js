import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useAuthStore = create(
  persist(
    (set) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isSessionExpired: false,
      login: (user, token, refreshToken) => set({ user, token, refreshToken, isAuthenticated: true, isSessionExpired: false }),
      setToken: (token) => set({ token }),
      logout: () => set({ user: null, token: null, refreshToken: null, isAuthenticated: false }),
      updateUser: (user) => set({ user }),
      setSessionExpired: (status) => set({ isSessionExpired: status }),
    }),
    {
      name: 'codearena-auth-storage',
    }
  )
);
