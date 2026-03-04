import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../utils/api';

interface User {
  id: string;
  email: string;
  fullName: string;
  firstName: string;
  role: 'SUPERADMIN' | 'ADMIN' | 'DUTY';
  color: string;
  phone: string;
  availabilityStatus: string;
}

interface AuthStore {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  setUser: (user: User | null) => void;
}

export const useAuthStore = create<AuthStore>()(
  persist(
    (set, get) => ({
      user: null,
      isLoading: false,

      login: async (email: string, password: string) => {
        set({ isLoading: true });
        const res = await api.post('/auth/login', { email, password });
        if (!res.data?.success) {
          set({ isLoading: false });
          throw Object.assign(new Error(res.data?.message || 'Login failed'), { response: res });
        }
        const accessToken = res.data.data?.accessToken;
        if (accessToken) {
          api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
          sessionStorage.setItem('__access_token__', accessToken);
        }
        set({ isLoading: false });
        // fetchMe is best-effort — don't fail login if it errors
        await get().fetchMe().catch(() => {});
      },

      logout: async () => {
        await api.post('/auth/logout').catch(() => {});
        delete api.defaults.headers.common['Authorization'];
        sessionStorage.removeItem('__access_token__');
        set({ user: null });
        window.location.href = '/login';
      },

      fetchMe: async () => {
        const res = await api.get('/auth/me');
        set({ user: res.data.data });
      },

      setUser: (user) => set({ user }),
    }),
    { name: 'dutyshift-auth', partialize: (s) => ({ user: s.user }) }
  )
);
