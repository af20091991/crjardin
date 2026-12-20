import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.0";

type Provider = "google_search_console" | "google_analytics_4" | "google_business_profile";
const PROVIDERS: Provider[] = [
  "google_search_console",
  "google_analytics_4",
  "google_business_profile",
];
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const SCOPES = [
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/business.manage",
];
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const LOVABLE_AUTH_ISSUER = "https://wdygsbmivqxvgkgpbrqc.supabase.co/auth/v1";
const lovableJwks = createRemoteJWKSet(new URL(`${LOVABLE_AUTH_ISSUER}/.well-known/jwks.json`));
const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

const safeJson = async (response: Response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const config = () => {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  const redirectUri = Deno.env.get("SITE_WEB_GOOGLE_REDIRECT_URI");
  const appUrl = Deno.env.get("SITE_WEB_APP_URL") ?? "/";
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri, appUrl };
};

const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
};

const randomState = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

const userIdFromRequest = async (req: Request) => {
  const value = req.headers.get("authorization");
  if (!value?.startsWith("Bearer ")) return null;
  const token = value.slice(7).trim();
  if (!token) return null;
  // Appel serveur à serveur (actualisation quotidienne du Radar) : clé de service + utilisateur ciblé.
  const actAs = req.headers.get("x-act-as-user")?.trim();
  if (actAs && SERVICE_ROLE_KEY && token === SERVICE_ROLE_KEY) return actAs;
  try {
    const { payload } = await jwtVerify(token, lovableJwks, {
      issuer: LOVABLE_AUTH_ISSUER,
      audience: "authenticated",
      algorithms: ["ES256", "RS256"],
    });
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
};

/**
 * Le rafraîchissement du token partagé peut échouer silencieusement (refresh_token
 * révoqué côté Google, app OAuth repassée en mode test, etc.). Sans ce marquage,
 * `site_web_connections.status` restait bloqué sur "connected" indéfiniment et la
 * carte Sources Google affichait "vérifiée" alors que tous les appels échouaient.
 */
const markConnectionsStatus = async (
  userId: string,
  status: "connected" | "error",
  lastError: string | null,
) => {
  for (const p of PROVIDERS) {
    await supabaseAdmin
      .from("site_web_connections")
      .update({ status, last_error: lastError, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", p);
  }
};

const tokenFor = async (userId: string, provider: Provider) => {
  const { data, error } = await supabaseAdmin.rpc("get_site_web_google_tokens", {
    p_user_id: userId,
    p_provider: provider,
  });
  if (error || !data?.access_token) return null;
  const expiresAt = data.expires_at ? new Date(data.expires_at).getTime() : 0;
  if (expiresAt > Date.now() + 90_000) return data.access_token;
  if (!data.refresh_token) {
    await markConnectionsStatus(userId, "error", "missing_refresh_token");
    return null;
  }
  const google = config();
  if (!google) return null;
  const refreshed = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: google.clientId,
      client_secret: google.clientSecret,
      refresh_token: data.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!refreshed.ok) {
    const body = await safeJson(refreshed);
    const reason = typeof body?.error === "string" ? body.error : `http_${refreshed.status}`;
    await markConnectionsStatus(userId, "error", `token_refresh_failed:${reason}`);
    return null;
  }
  const tokens = await safeJson(refreshed);
  if (!tokens?.access_token) {
    await markConnectionsStatus(userId, "error", "token_refresh_empty_response");
    return null;
  }
  const expires = new Date(Date.now() + Number(tokens.expires_in ?? 3600) * 1000).toISOString();
  for (const p of PROVIDERS) {
    await supabaseAdmin.rpc("store_site_web_google_tokens", {
      p_user_id: userId,
      p_provider: p,
      p_access_token: tokens.access_token,
      p_refresh_token: data.refresh_token,
      p_expires_at: expires,
    });
  }
  return tokens.access_token;
};

const googleFetch = async (
  userId: string,
  provider: Provider,
  input: string,
  init?: RequestInit,
) => {
  const accessToken = await tokenFor(userId, provider);
  if (!accessToken)
    return new Response(JSON.stringify({ error: "google_token_unavailable" }), { status: 401 });
  const headers = new Headers(init?.headers);
  headers.set("authorization", `Bearer ${accessToken}`);
  if (!headers.has("content-type") && init?.body) headers.set("content-type", "application/json");
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) {
    await markConnectionsStatus(userId, "error", "google_access_revoked");
  }
  // Date et résultat de la dernière lecture Google (jamais de jeton ni de contenu).
  await supabaseAdmin
    .from("site_web_connections")
    .update({
      last_sync_at: new Date().toISOString(),
      last_sync_status: response.ok ? "ok" : `http_${response.status}`,
    })
    .eq("user_id", userId)
    .eq("provider", provider);
  return response;
};

// Un 401 de Google signifie que l'accès a été révoqué ou expiré : il faut reconnecter Google.
const googleFailure = (response: Response, fallback: string) =>
  response.status === 401 ? "google_reconnect_required" : fallback;

const googleError = async (response: Response) => {
  const body = await safeJson(response.clone());
  const message =
    typeof body?.error?.message === "string"
      ? body.error.message
      : typeof body?.error_description === "string"
        ? body.error_description
        : typeof body?.error?.status === "string"
          ? body.error.status
          : null;
  return { status: response.status, message };
};

const callbackRedirect = (appUrl: string, params: Record<string, string>) => {
  const target = new URL(appUrl);
  Object.entries(params).forEach(([key, value]) => target.searchParams.set(key, value));
  return Response.redirect(target.toString(), 302);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  try {
    const url = new URL(req.url);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = String(url.searchParams.get("action") ?? body.action ?? "status");
    const provider = String(
      url.searchParams.get("provider") ?? body.provider ?? "google_search_console",
    ) as Provider;
    if (!PROVIDERS.includes(provider)) return json({ error: "unsupported_provider" }, 400);

    if (action === "callback") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const google = config();
      if (!code || !state || !google) return json({ error: "invalid_oauth_callback" }, 400);
      const stateHash = await sha256(state);
      const { data: rows } = await supabaseAdmin
        .from("site_web_oauth_states")
        .select("user_id, provider, expires_at")
        .eq("state_hash", stateHash)
        .limit(1);
      const row = rows?.[0];
      const callbackProvider = row?.provider as Provider | undefined;
      if (
        !row ||
        !callbackProvider ||
        !PROVIDERS.includes(callbackProvider) ||
        new Date(row.expires_at).getTime() <= Date.now()
      ) {
        return callbackRedirect(google.appUrl, {
          site_web_google: "error",
          reason: "invalid_or_expired_state",
        });
      }
      const tokenResponse = await fetch(GOOGLE_TOKEN, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          redirect_uri: google.redirectUri,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenResponse.ok)
        return callbackRedirect(google.appUrl, {
          site_web_google: "error",
          reason: "token_exchange_failed",
        });
      const tokens = await safeJson(tokenResponse);
      if (!tokens?.access_token || !tokens?.refresh_token)
        return callbackRedirect(google.appUrl, {
          site_web_google: "error",
          reason: "token_storage_failed",
        });
      const expiresAt = new Date(
        Date.now() + Number(tokens.expires_in ?? 3600) * 1000,
      ).toISOString();
      for (const p of PROVIDERS) {
        const stored = await supabaseAdmin.rpc("store_site_web_google_tokens", {
          p_user_id: row.user_id,
          p_provider: p,
          p_access_token: tokens.access_token,
          p_refresh_token: tokens.refresh_token,
          p_expires_at: expiresAt,
        });
        if (stored.error)
          return callbackRedirect(google.appUrl, {
            site_web_google: "error",
            reason: "token_storage_failed",
          });
      }
      await supabaseAdmin.rpc("consume_site_web_oauth_state", {
        p_state_hash: stateHash,
        p_user_id: row.user_id,
        p_provider: callbackProvider,
      });
      return callbackRedirect(google.appUrl, { site_web_google: "connected" });
    }

    const userId = await userIdFromRequest(req);
    if (!userId) return json({ error: "unauthorized" }, 401);

    if (action === "status") {
      const { data } = await supabaseAdmin
        .from("site_web_connections")
        .select(
          "provider,status,external_account_id,external_account_name,scopes,token_expires_at,last_sync_at,last_sync_status,last_error,metadata",
        )
        .eq("user_id", userId)
        .eq("provider", provider)
        .maybeSingle();
      return json(data ?? { provider, status: "disconnected" });
    }

    if (action === "connect") {
      const google = config();
      if (!google) return json({ error: "google_oauth_not_configured" }, 503);
      const state = randomState();
      const stateHash = await sha256(state);
      const { error } = await supabaseAdmin.from("site_web_oauth_states").insert({
        state_hash: stateHash,
        user_id: userId,
        provider,
        expires_at: new Date(Date.now() + 600000).toISOString(),
      });
      if (error) return json({ error: "oauth_state_storage_failed" }, 500);
      const authUrl = new URL(GOOGLE_AUTH);
      authUrl.searchParams.set("client_id", google.clientId);
      authUrl.searchParams.set("redirect_uri", google.redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", SCOPES.join(" "));
      authUrl.searchParams.set("access_type", "offline");
      authUrl.searchParams.set("prompt", "consent");
      authUrl.searchParams.set("state", state);
      return json({ provider, authorization_url: authUrl.toString() });
    }

    if (action === "list_sites") {
      const response = await googleFetch(
        userId,
        "google_search_console",
        "https://www.googleapis.com/webmasters/v3/sites",
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "search_console_sites_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      return payload === null
        ? json({ error: "search_console_sites_invalid_response" }, 502)
        : json(payload);
    }

    if (action === "search_analytics") {
      const siteUrl = String(url.searchParams.get("siteUrl") ?? body.siteUrl ?? "");
      const startDate = String(url.searchParams.get("startDate") ?? body.startDate ?? "");
      const endDate = String(url.searchParams.get("endDate") ?? body.endDate ?? "");
      const dimensions =
        Array.isArray(body.dimensions) && body.dimensions.length ? body.dimensions : ["date"];
      if (!siteUrl || !startDate || !endDate)
        return json({ error: "missing_site_or_date_range" }, 400);
      const response = await googleFetch(
        userId,
        "google_search_console",
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
        {
          method: "POST",
          body: JSON.stringify({ startDate, endDate, dimensions, rowLimit: 25000 }),
        },
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "search_console_analytics_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      return payload === null
        ? json({ error: "search_console_analytics_invalid_response" }, 502)
        : json(payload);
    }

    if (action === "list_properties") {
      const response = await googleFetch(
        userId,
        "google_analytics_4",
        "https://analyticsadmin.googleapis.com/v1beta/accountSummaries",
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "analytics_properties_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      if (payload === null) return json({ error: "analytics_properties_invalid_response" }, 502);
      const properties = (payload.accountSummaries ?? []).flatMap(
        (account: {
          propertySummaries?: Array<{
            property: string;
            displayName?: string;
            propertyType?: string;
          }>;
        }) =>
          (account.propertySummaries ?? []).map((property) => ({
            name: property.property,
            displayName: property.displayName,
            propertyType: property.propertyType,
          })),
      );
      return json({ properties });
    }

    if (action === "run_report") {
      const propertyId = String(
        url.searchParams.get("propertyId") ?? body.propertyId ?? "",
      ).replace(/^properties\//, "");
      const startDate = String(url.searchParams.get("startDate") ?? body.startDate ?? "");
      const endDate = String(url.searchParams.get("endDate") ?? body.endDate ?? "");
      const dimensions = Array.isArray(body.dimensions) ? body.dimensions : [];
      const metrics = Array.isArray(body.metrics) ? body.metrics : [];
      // Les totaux GA4 n'ont aucune dimension : seules les métriques sont obligatoires.
      if (!propertyId || !startDate || !endDate || !metrics.length)
        return json({ error: "missing_analytics_report_parameters" }, 400);
      const response = await googleFetch(
        userId,
        "google_analytics_4",
        `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`,
        {
          method: "POST",
          body: JSON.stringify({
            dateRanges: [{ startDate, endDate }],
            dimensions: dimensions.map((name: string) => ({ name })),
            metrics: metrics.map((name: string) => ({ name })),
          }),
        },
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "analytics_report_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      return payload === null
        ? json({ error: "analytics_report_invalid_response" }, 502)
        : json(payload);
    }

    if (action === "list_accounts") {
      const response = await googleFetch(
        userId,
        "google_business_profile",
        "https://mybusinessaccountmanagement.googleapis.com/v1/accounts",
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "business_profile_accounts_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      return payload === null
        ? json({ error: "business_profile_accounts_invalid_response" }, 502)
        : json(payload);
    }

    if (action === "list_locations") {
      const accountName = String(url.searchParams.get("accountName") ?? body.accountName ?? "");
      if (!accountName) return json({ error: "missing_account_name" }, 400);
      const response = await googleFetch(
        userId,
        "google_business_profile",
        `https://mybusinessbusinessinformation.googleapis.com/v1/${accountName}/locations?readMask=name,title,storefrontAddress,websiteUri`,
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "business_profile_locations_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      return payload === null
        ? json({ error: "business_profile_locations_invalid_response" }, 502)
        : json(payload);
    }

    if (action === "performance") {
      const locationName = String(url.searchParams.get("locationName") ?? body.locationName ?? "");
      const startDate = String(url.searchParams.get("startDate") ?? body.startDate ?? "");
      const endDate = String(url.searchParams.get("endDate") ?? body.endDate ?? "");
      if (!locationName || !startDate || !endDate)
        return json({ error: "missing_performance_parameters" }, 400);
      const metrics = [
        "WEBSITE_CLICKS",
        "CALL_CLICKS",
        "BUSINESS_DIRECTION_REQUESTS",
        "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
        "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
        "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
        "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
      ];
      const params = new URLSearchParams();
      for (const metric of metrics) params.append("dailyMetrics", metric);
      params.set("dailyRange.start_date.year", startDate.slice(0, 4));
      params.set("dailyRange.start_date.month", String(Number(startDate.slice(5, 7))));
      params.set("dailyRange.start_date.day", String(Number(startDate.slice(8, 10))));
      params.set("dailyRange.end_date.year", endDate.slice(0, 4));
      params.set("dailyRange.end_date.month", String(Number(endDate.slice(5, 7))));
      params.set("dailyRange.end_date.day", String(Number(endDate.slice(8, 10))));
      const response = await googleFetch(
        userId,
        "google_business_profile",
        `https://businessprofileperformance.googleapis.com/v1/${locationName}:fetchMultiDailyMetricsTimeSeries?${params.toString()}`,
      );
      if (!response.ok)
        return json(
          {
            error: googleFailure(response, "business_profile_performance_failed"),
            ...(await googleError(response)),
          },
          502,
        );
      const payload = await safeJson(response);
      if (payload === null)
        return json({ error: "business_profile_performance_invalid_response" }, 502);
      return json(payload);
    }

    return json({ error: "unknown_action" }, 400);
  } catch (error) {
    console.error("site-web-api unhandled error", error);
    return json(
      { error: "internal_error", message: error instanceof Error ? error.message : String(error) },
      500,
    );
  }
});
