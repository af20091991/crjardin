import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { isNetworkFailure, readRememberedEmail, rememberLoginEmail } from "@/lib/offline-identity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2 } from "lucide-react";
import { isOfflineSimulationOn, setOfflineSimulation } from "@/lib/offline-simulation";
import { toast } from "sonner";
import {
  biometricLoginEnabled,
  canOfferBiometricLogin,
  forgetBiometricLogin,
  readBiometricLogin,
  saveBiometricLogin,
} from "@/lib/biometric-login";

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState(() => readRememberedEmail());
  const simulated = isOfflineSimulationOn();
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) navigate({ to: "/" });
  }, [user, loading, navigate]);

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        // Message volontairement identique que le compte existe ou non (pas de fuite d'information).
        toast.success(
          "Si un compte existe pour cette adresse, un e-mail avec un lien de réinitialisation vient d'être envoyé.",
        );
        setMode("signin");
        return;
      }
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { display_name: displayName },
          },
        });
        if (error) throw error;
        // Supabase renvoie un utilisateur "identities: []" quand l'adresse est déjà utilisée
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          toast.error(
            "Cette adresse e-mail est déjà utilisée. Connectez-vous ou utilisez « Mot de passe oublié ».",
          );
          setMode("signin");
          return;
        }
        toast.success("Compte créé. Il doit être validé par un administrateur avant l'accès.");
        setMode("signin");
      } else {
        const cleanEmail = email.trim();
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        rememberLoginEmail(cleanEmail);
        if (!biometricLoginEnabled() && (await canOfferBiometricLogin())) {
          if (window.confirm("Se connecter avec l'empreinte la prochaine fois ?")) {
            await saveBiometricLogin(email.trim(), password);
          }
        }
        const { recordLogin } = await import("@/lib/admin");
        await recordLogin();
        navigate({ to: "/" });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur de connexion";
      if (isOfflineSimulationOn()) {
        toast.error(
          "Le mode hors ligne simulé est actif. Désactivez-le avec le bouton ci-dessous, puis reconnectez-vous.",
        );
      } else if (isNetworkFailure(err)) {
        toast.error(
          "Pas de connexion au serveur. Connectez-vous une fois en ligne pour pouvoir travailler hors connexion.",
        );
      } else if (/already registered|already been registered/i.test(msg)) {
        toast.error("Cette adresse e-mail est déjà utilisée. Connectez-vous plutôt.");
        setMode("signin");
      } else if (/email not confirmed/i.test(msg)) {
        toast.error("Votre compte n'est pas encore validé par l'administrateur.");
      } else if (/invalid login credentials/i.test(msg)) {
        toast.error("E-mail ou mot de passe incorrect.");
      } else {
        toast.error(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleBiometric() {
    setBusy(true);
    try {
      const creds = await readBiometricLogin();
      if (!creds) return;
      const { error } = await supabase.auth.signInWithPassword(creds);
      if (error) {
        await forgetBiometricLogin();
        toast.error("Identifiants expirés. Connectez-vous avec votre mot de passe.");
        return;
      }
      const { recordLogin } = await import("@/lib/admin");
      await recordLogin();
      navigate({ to: "/" });
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    const { lovable } = await import("@/integrations/lovable/index");
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) {
      toast.error("Connexion Google impossible");
      setBusy(false);
      return;
    }
    if (result.redirected) return;
    const { recordLogin } = await import("@/lib/admin");
    await recordLogin();
    navigate({ to: "/" });
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-secondary/40 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <img src="/pilotpro-logo.svg" alt="Pilot Pro" className="mb-3 h-40 w-40 object-contain" />
          <h1 className="font-serif text-3xl font-semibold text-primary">De la graine au jardin</h1>
          <p className="mt-1 text-sm font-medium text-accent">
            paysagiste · au rythme de la nature
          </p>
        </div>
        {simulated && (
          <div
            role="status"
            className="mb-4 rounded-md border border-accent/40 bg-accent/10 p-3 text-center text-sm"
          >
            <p className="mb-2">
              Le mode hors ligne simulé (test) est actif : la connexion est bloquée.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOfflineSimulation(false)}
            >
              Désactiver le mode hors ligne simulé
            </Button>
          </div>
        )}
        <Card className="border-border/60 shadow-sm">
          <CardContent className="pt-6">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleGoogle}
              disabled={busy}
            >
              <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
                />
              </svg>
              Continuer avec Google
            </Button>

            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <div className="h-px flex-1 bg-border" />
              ou
              <div className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={handleEmail} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="name">Nom / Entreprise</Label>
                  <Input
                    id="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Votre nom"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.fr"
                />
              </div>
              {mode !== "forgot" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Mot de passe</Label>
                    {mode === "signin" && (
                      <button
                        type="button"
                        className="text-xs font-medium text-primary hover:underline"
                        onClick={() => setMode("forgot")}
                      >
                        Mot de passe oublié ?
                      </button>
                    )}
                  </div>
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
              )}
              {mode === "forgot" && (
                <p className="text-xs text-muted-foreground">
                  Saisissez votre adresse e-mail : vous recevrez un lien pour choisir un nouveau mot
                  de passe.
                </p>
              )}
              {mode === "signin" && biometricLoginEnabled() && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={busy}
                  onClick={handleBiometric}
                >
                  Se connecter avec l'empreinte
                </Button>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {mode === "signin"
                  ? "Se connecter"
                  : mode === "signup"
                    ? "Créer mon compte"
                    : "Envoyer le lien"}
              </Button>
            </form>

            <p className="mt-5 text-center text-sm text-muted-foreground">
              {mode === "signin" ? "Pas encore de compte ?" : "Déjà inscrit ?"}{" "}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              >
                {mode === "signin" ? "Créer un compte" : "Se connecter"}
              </button>
            </p>
          </CardContent>
        </Card>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/auth" className="hover:underline">
            Conditions d'utilisation
          </Link>
        </p>
      </div>
    </div>
  );
}

export { AuthPage };
export default AuthPage;
