import { createFileRoute } from "@tanstack/react-router";
import { LoadingState } from "@/components/pilot/LoadingState";
import { useState } from "react";
import { Crown } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsAdmin } from "@/hooks/use-admin";
import { usePremiumAdminData } from "@/components/premium-admin/data";
import {
  DisabledPremiumAccounts,
  useDisabledPremiumAccounts,
} from "@/components/premium-admin/DisabledPremiumAccounts";
import { OverviewTab } from "@/components/premium-admin/OverviewTab";
import { AlertsTab } from "@/components/premium-admin/AlertsTab";
import { InboxTab } from "@/components/premium-admin/InboxTab";
import { CalendarsTab } from "@/components/premium-admin/CalendarsTab";
import { ActivityTab } from "@/components/premium-admin/ActivityTab";

function CountBadge({ value }: { value: number }) {
  if (value <= 0) return null;
  return <Badge className="ml-2 h-5 min-w-5 justify-center px-1.5 text-[11px]">{value}</Badge>;
}

function PremiumClientsPage() {
  const { isAdmin, isLoading: adminLoading } = useIsAdmin();
  const data = usePremiumAdminData(isAdmin);
  const disabled = useDisabledPremiumAccounts(isAdmin);
  const [tab, setTab] = useState("overview");
  const [calendarClientId, setCalendarClientId] = useState<string | null>(null);
  const [composeFor, setComposeFor] = useState<{ clientId: string; nonce: number } | null>(null);

  if (!adminLoading && !isAdmin) {
    return (
      <AppShell title="Comptes Premium">
        <div className="mx-auto max-w-3xl rounded-2xl border bg-background p-8 text-center">
          <Crown className="mx-auto h-9 w-9 text-muted-foreground" />
          <h1 className="mt-4 font-serif text-2xl font-semibold">Accès administrateur requis</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Cette page regroupe les informations de suivi des comptes Premium.
          </p>
        </div>
      </AppShell>
    );
  }

  const pendingMessages = data.rows.reduce((sum, row) => sum + row.pendingMessages, 0);
  const alertCount = data.rows.filter((row) => row.alerts.length > 0).length;

  function openCalendar(clientId: string) {
    setCalendarClientId(clientId);
    setTab("calendars");
  }

  function openMessage(clientId: string) {
    setComposeFor({ clientId, nonce: Date.now() });
    setTab("inbox");
  }

  return (
    <AppShell title="Comptes Premium">
      <div className="mx-auto w-full max-w-[1152px] space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Administration Premium</p>
            <h1 className="text-2xl font-medium tracking-tight">Comptes Premium</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Suivez les comptes, messages, calendriers et consultations Premium.
            </p>
          </div>
          <Badge variant="secondary" className="gap-1.5 px-3 py-1.5">
            <Crown className="h-3.5 w-3.5 text-primary" />
            {data.rows.length} actif{data.rows.length > 1 ? "s" : ""}
            {(disabled.data?.length ?? 0) > 0 && ` · ${disabled.data?.length} désactivé(s)`}
          </Badge>
        </header>

        {adminLoading || data.isLoading ? (
          <LoadingState label="Chargement de l'administration Premium…" />
        ) : data.error ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
            {data.error instanceof Error ? data.error.message : "Erreur de chargement de Premium."}
          </div>
        ) : (
          <div className="space-y-6">
            <DisabledPremiumAccounts rows={disabled.data ?? []} />
            <Tabs value={tab} onValueChange={setTab} className="space-y-6">
              <TabsList className="h-auto flex-wrap justify-start gap-1">
                <TabsTrigger value="overview">Vue d'ensemble</TabsTrigger>
                <TabsTrigger value="alerts">
                  Alertes
                  <CountBadge value={alertCount} />
                </TabsTrigger>
                <TabsTrigger value="inbox">
                  Messagerie
                  <CountBadge value={pendingMessages} />
                </TabsTrigger>
                <TabsTrigger value="calendars">Calendriers</TabsTrigger>
                <TabsTrigger value="activity">Activité</TabsTrigger>
              </TabsList>

              <TabsContent value="overview">
                <OverviewTab
                  rows={data.rows}
                  access={data.access}
                  onOpenCalendar={openCalendar}
                  onOpenMessage={openMessage}
                />
              </TabsContent>
              <TabsContent value="alerts">
                <AlertsTab rows={data.rows} onOpenCalendar={openCalendar} />
              </TabsContent>
              <TabsContent value="inbox">
                <InboxTab rows={data.rows} messages={data.messages} composeFor={composeFor} />
              </TabsContent>
              <TabsContent value="calendars">
                <CalendarsTab
                  rows={data.rows}
                  selectedClientId={calendarClientId}
                  onSelectClient={setCalendarClientId}
                />
              </TabsContent>
              <TabsContent value="activity">
                <ActivityTab
                  rows={data.rows}
                  access={data.access}
                  documents={data.documents}
                  documentViews={data.documentViews}
                  recommendations={data.recommendations}
                  sentReports={data.sentReports}
                />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export { PremiumClientsPage };
export default PremiumClientsPage;
