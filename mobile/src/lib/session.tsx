import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { clearNotifications } from './notifications';
import * as Api from './api';
import type { AuthResponse, User } from './types';
import { clearApiCache } from './useApi';

interface SessionValue {
  ready: boolean;
  onboarded: boolean;
  serverUrl: string;
  user: User | null;
  completeOnboarding: () => Promise<void>;
  restartOnboarding: () => Promise<void>;
  changeServer: (url: string) => Promise<void>;
  signIn: (auth: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [onboarded, setOnboardedState] = useState(false);
  const [serverUrl, setServerUrlState] = useState('');
  const [user, setUser] = useState<User | null>(null);

  const signOut = useCallback(async () => {
    await clearNotifications().catch(() => undefined);
    await Api.setToken(null);
    // Rien de personnel ne reste sur un appareil partagé, à commencer par la copie hors-ligne (messages, ligues).
    await clearApiCache().catch(() => undefined);
    await AsyncStorage.multiRemove(Object.values(Api.PERSONAL_KEYS)).catch(() => undefined);
    setUser(null);
  }, []);

  useEffect(() => {
    Api.setUnauthorizedHandler(() => {
      void signOut();
    });
    (async () => {
      const stored = await Api.loadStoredState();
      setServerUrlState(stored.serverUrl);
      setOnboardedState(stored.onboarded);
      if (stored.token && stored.serverUrl) {
        try {
          setUser(await Api.api<User>('/me'));
        } catch (e) {
          // Serveur injoignable : on garde le jeton pour réessayer plus tard, sinon on déconnecte.
          if (e instanceof Api.ApiError && e.status === 401) await signOut();
        }
      }
      setReady(true);
    })();
  }, [signOut]);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      onboarded,
      serverUrl,
      user,
      completeOnboarding: async () => {
        await Api.setOnboarded(true);
        setOnboardedState(true);
      },
      restartOnboarding: async () => {
        await Api.setOnboarded(false);
        setOnboardedState(false);
      },
      changeServer: async (url: string) => {
        const saved = await Api.setServerUrl(url);
        setServerUrlState(saved);
      },
      signIn: async (auth: AuthResponse) => {
        await Api.setToken(auth.token);
        setUser(auth.user);
      },
      signOut,
    }),
    [ready, onboarded, serverUrl, user, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession doit être utilisé dans <SessionProvider>');
  return ctx;
}
