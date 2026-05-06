import { create } from 'zustand';
import { getActiveUser, getAllUsers, switchUser as dbSwitchUser, createUser as dbCreateUser, deleteUser as dbDeleteUser } from '@/db';
import type { User } from '@/types';

interface UserState {
  currentUser: User | null;
  allUsers: User[];
  isLoading: boolean;
  error: string | null;
  
  loadUsers: () => Promise<void>;
  switchUser: (userId: number) => Promise<void>;
  createNewUser: (username: string, avatar?: string) => Promise<User | null>;
  removeUser: (userId: number) => Promise<void>;
}

export const useUserStore = create<UserState>((set) => ({
  currentUser: null,
  allUsers: [],
  isLoading: false,
  error: null,
  
  loadUsers: async () => {
    set({ isLoading: true, error: null });
    try {
      const [active, all] = await Promise.all([
        getActiveUser(),
        getAllUsers(),
      ]);
      set({ currentUser: active, allUsers: all, isLoading: false });
    } catch (error) {
      set({ error: (error as Error).message, isLoading: false });
    }
  },
  
  switchUser: async (userId: number) => {
    set({ isLoading: true, error: null });
    try {
      await dbSwitchUser(userId);
      const active = await getActiveUser();
      const all = await getAllUsers();
      set({ currentUser: active, allUsers: all, isLoading: false });
    } catch (error) {
      set({ error: (error as Error).message, isLoading: false });
    }
  },
  
  createNewUser: async (username: string, avatar: string = '👤') => {
    set({ isLoading: true, error: null });
    try {
      const newUser = await dbCreateUser(username, avatar);
      const all = await getAllUsers();
      set({ currentUser: newUser, allUsers: all, isLoading: false });
      return newUser;
    } catch (error) {
      set({ error: (error as Error).message, isLoading: false });
      return null;
    }
  },
  
  removeUser: async (userId: number) => {
    set({ isLoading: true, error: null });
    try {
      await dbDeleteUser(userId);
      const active = await getActiveUser();
      const all = await getAllUsers();
      set({ currentUser: active, allUsers: all, isLoading: false });
    } catch (error) {
      set({ error: (error as Error).message, isLoading: false });
    }
  },
}));
