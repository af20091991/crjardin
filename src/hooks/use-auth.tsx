import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isOfflineSimulationOn } from "@/lib/offline-simulation";
import { readOfflineIdentity } from "@/lib/offline-identity";

/** Hors connexion, sans session en ligne : on reprend le compte mémorisé. */
function offlineUser(): User | null {
  const offline =
    (typeof navigator !== "undefined" && navigator.onLine === false) || isOfflineSimulationOn();
  if (!offline) return null;
  const local = readOfflineIdentity();
  return local ? ({ id: local.userId, email: local.email } as unknown as User) : null;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ user: null, session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, session: null, loading: true });

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ user: session?.user ?? offlineUser(), session, loading: false });
    });

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        setState({
          user: data.session?.user ?? offlineUser(),
          session: data.session,
          loading: false,
        });
      })
      .catch(() => {
        setState({ user: offlineUser(), session: null, loading: false });
      });

    return () => sub.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
