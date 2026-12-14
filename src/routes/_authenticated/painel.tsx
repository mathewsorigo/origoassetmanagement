import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Laptop,
  Smartphone,
  AlertTriangle,
  UserX,
  WifiOff,
  ShieldAlert,
  MapPinOff,
  ChevronRight,
  CalendarClock,
  CheckCircle2,
} from "lucide-react";
import { lazy, Suspense } from "react";

const StatusDonut = lazy(() =>
  import("@/components/painel-charts").then((m) => ({ default: m.StatusDonut })),
);
const TypeBars = lazy(() =>
  import("@/components/painel-charts").then((m) => ({ default: m.TypeBars })),
);
const MonthlyLine = lazy(() =>
  import("@/components/painel-charts").then((m) => ({ default: m.MonthlyLine })),
);
const AssetLocationMap = lazy(() =>
  import("@/components/asset-location-map").then((m) => ({ default: m.AssetLocationMap })),
);
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { QueryError } from "@/components/query-error";
import { StatCard } from "@/components/stat-card";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { assetStatusLabel, assetTypeLabel, formatDate } from "@/lib/format";
import { dashboardSummaryOptions } from "@/lib/dashboard";
import { mergeLocations } from "@/lib/asset-alerts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Painel · Órigo Ativos" },
      {
        name: "description",
        content: "Visão geral dos equipamentos, vínculos e distribuição por localidade.",
      },
      { property: "og:title", content: "Painel · Órigo Ativos" },
      { property: "og:description", content: "Visão geral do inventário de TI da Órigo Energia." },
    ],
  }),
  component: Painel,
});

const statusColors: Record<string, string> = {
  disponivel: "var(--info)",
  em_uso: "var(--success)",
  manutencao: "var(--warning)",
  devolvido: "var(--muted-foreground)",
  extraviado: "var(--destructive)",
};

function ChartFallback() {
  return <Skeleton className="h-52 w-full" />;
}

const alertTiles = [
  {
    key: "inactive_holder",
    label: "Com colaborador inativo",
    hint: "Equipamento ainda não devolvido",
    icon: UserX,
    search: { titular: "inativo" },
  },
  {
    key: "stale_checkin",
    label: "Sem check-in há +30 dias",
    hint: "Em uso, sem sinal recente",
    icon: WifiOff,
    search: { situacao: "em_uso", checkin: "30" },
  },
  {
    key: "no_bitdefender",
    label: "Sem Bitdefender",
    hint: "Em uso, sem proteção detectada",
    icon: ShieldAlert,
    search: { situacao: "em_uso", protecao: "sem" },
  },
  {
    key: "no_location",
    label: "Sem localidade",
    hint: "Em uso, sem localidade vista",
    icon: MapPinOff,
    search: { situacao: "em_uso", local: "sem" },
  },
] as const;

function Painel() {
  const { data, isLoading, isError, refetch } = useQuery(dashboardSummaryOptions);
  const recent = useQuery({
    queryKey: ["painel", "recent-assignments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("assignments")
        .select(
          "id,assigned_at,status,employee:employees(full_name),asset:assets(serial_number,brand,model)",
        )
        .eq("status", "ativo")
        .order("assigned_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data;
    },
  });
  const hasLeases = (data?.alerts.lease_60 ?? 0) > 0;
  const leases = useQuery({
    queryKey: ["painel", "leases-60"],
    enabled: hasLeases,
    queryFn: async () => {
      const today = new Date();
      const limit = new Date(today.getTime() + 60 * 24 * 60 * 60 * 1000);
      const { data, error } = await supabase
        .from("assets")
        .select("id,asset_type,lease_end,serial_number,brand,model")
        .is("archived_at", null)
        .gte("lease_end", today.toISOString().slice(0, 10))
        .lt("lease_end", limit.toISOString().slice(0, 10))
        .order("lease_end")
        .limit(60);
      if (error) throw error;
      return data;
    },
  });

  const count = (status: string) => data?.by_status[status] ?? 0;
  const locations = mergeLocations(data?.locations ?? []);
  const withoutLocation = data?.without_location ?? 0;
  const soon = hasLeases ? (leases.data ?? []) : [];
  const alerts = data?.alerts;
  const leaseAlerts = alerts ? alerts.lease_90 + alerts.lease_expired : 0;

  const statusData = Object.keys(assetStatusLabel)
    .map((s) => ({ key: s, name: assetStatusLabel[s]!, value: count(s) }))
    .filter((d) => d.value > 0);

  const typeData = Object.keys(assetTypeLabel)
    .map((t) => ({ name: assetTypeLabel[t]!, total: data?.by_type[t] ?? 0 }))
    .filter((d) => d.total > 0);

  const months = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      key,
      name: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
      total: data?.by_month[key] ?? 0,
    };
  });

  if (isError) return <QueryError retry={refetch} />;

  return (
    <div>
      <PageHeader
        breadcrumb="Painel"
        title="Painel"
        description="Resumo do inventário, vínculos ativos e pontos que precisam de atenção."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total de equipamentos"
          to="/ativos"
          value={data?.total ?? 0}
          icon={Laptop}
          loading={isLoading}
          hint={`${data?.employees ?? 0} colaboradores cadastrados`}
        />
        <StatCard
          label="Em uso"
          to="/ativos"
          search={{ situacao: "em_uso" }}
          value={count("em_uso")}
          icon={Smartphone}
          tone="success"
          loading={isLoading}
          hint={
            (data?.agreements ?? 0) > 0
              ? `${data?.signed ?? 0} termos assinados`
              : `${data?.active ?? 0} vínculos ativos`
          }
        />
        <StatCard
          label="Disponíveis"
          to="/ativos"
          search={{ situacao: "disponivel" }}
          value={count("disponivel")}
          icon={CheckCircle2}
          tone="info"
          loading={isLoading}
          hint="Prontos para entrega"
        />
        <StatCard
          label="Em manutenção"
          to="/ativos"
          search={{ situacao: "manutencao" }}
          value={count("manutencao")}
          icon={AlertTriangle}
          tone="warning"
          loading={isLoading}
          hint={
            (data?.contracts ?? 0) > 0
              ? `${alerts?.lease_60 ?? 0} locações vencendo em 60 dias`
              : "Fora de uso para reparo"
          }
        />
      </div>

      <Card className="mt-5">
        <CardHeader className="pb-3">
          <CardTitle>Precisa de atenção</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {alertTiles.map((tile) => {
              const value = alerts?.[tile.key] ?? 0;
              return (
                <Link
                  key={tile.key}
                  to="/ativos"
                  search={tile.search as never}
                  className={cn(
                    "group flex items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/40 hover:bg-muted/30",
                    value > 0 && "border-destructive/25 bg-destructive/[0.04]",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-md border bg-card",
                      value > 0 ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    <tile.icon className="size-4" />
                  </span>
                  {isLoading ? (
                    <Skeleton className="h-7 w-10" />
                  ) : (
                    <span className="num font-display text-2xl font-semibold leading-none">
                      {value.toLocaleString("pt-BR")}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-tight">
                      {tile.label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-tight text-muted-foreground">
                      {value > 0 ? tile.hint : "Tudo certo por aqui"}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              );
            })}
          </div>
          {leaseAlerts > 0 && alerts && (
            <Link
              to="/contratos"
              className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-warning/40 bg-warning/10 p-3 text-[13px] transition-colors hover:bg-warning/20"
            >
              <CalendarClock className="size-4 shrink-0" />
              <span className="font-medium">Locações</span>
              <span>{alerts.lease_expired} vencidas</span>
              <span>{alerts.lease_30} vencem em 30 dias</span>
              <span>{alerts.lease_60} em 60 dias</span>
              <span>{alerts.lease_90} em 90 dias</span>
              <ChevronRight className="ml-auto size-4 text-muted-foreground" />
            </Link>
          )}
        </CardContent>
      </Card>

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Equipamentos por situação</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-52 w-full" />
            ) : statusData.length === 0 ? (
              <p className="py-14 text-center text-sm text-muted-foreground">
                Sem equipamentos cadastrados.
              </p>
            ) : (
              <Suspense fallback={<ChartFallback />}>
                <StatusDonut data={statusData} colors={statusColors} />
              </Suspense>
            )}
            <div className="mt-3 flex flex-wrap gap-3">
              {statusData.map((d) => (
                <span key={d.key} className="flex items-center gap-1.5 text-xs">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: statusColors[d.key] ?? "var(--chart-1)" }}
                  />
                  {d.name} · <span className="font-semibold">{d.value}</span>
                </span>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Por tipo de equipamento</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-52 w-full" />
            ) : (
              <Suspense fallback={<ChartFallback />}>
                <TypeBars data={typeData} />
              </Suspense>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Vínculos por mês</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-52 w-full" />
            ) : (
              <Suspense fallback={<ChartFallback />}>
                <MonthlyLine data={months} />
              </Suspense>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <Card className="flex h-full flex-col">
          <CardHeader>
            <CardTitle>Equipamentos por localidade</CardTitle>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col">
            {isLoading ? (
              <Skeleton className="h-80 w-full" />
            ) : (
              <Suspense fallback={<Skeleton className="h-80 w-full" />}>
                <AssetLocationMap data={locations} withoutLocation={withoutLocation} />
              </Suspense>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>
              Últimos vínculos
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {data?.active ?? 0} ativos
              </span>
            </CardTitle>
            <Link to="/vinculos" className="text-xs text-primary hover:underline">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {(recent.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum vínculo ativo.</p>
            )}
            {(recent.data ?? []).map((a) => {
              const asset = a.asset as {
                serial_number?: string;
                brand?: string;
                model?: string;
              } | null;
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-md border p-2.5 transition-colors hover:bg-muted/30"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {(a.employee as { full_name?: string } | null)?.full_name ?? "—"}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {asset?.brand} {asset?.model} · {asset?.serial_number}
                    </p>
                  </div>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatDate(a.assigned_at)}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {soon.length > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-primary" /> Locações vencendo em 60 dias
              </CardTitle>
            </CardHeader>
            <CardContent>
              {
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {soon.map((a) => {
                    const days = Math.max(
                      0,
                      Math.ceil(
                        (new Date(a.lease_end!).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
                      ),
                    );
                    const pct = Math.min(100, Math.max(4, ((60 - days) / 60) * 100));
                    return (
                      <div
                        key={a.id}
                        className="rounded-lg border p-3 transition-colors hover:bg-muted/30"
                      >
                        <p className="truncate text-sm font-medium">
                          {`${a.brand ?? ""} ${a.model ?? ""}`.trim() || a.serial_number}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {assetTypeLabel[a.asset_type]} · {a.serial_number}
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-warning transition-all duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          Vence em {days} dia{days === 1 ? "" : "s"} · {formatDate(a.lease_end)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              }
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
