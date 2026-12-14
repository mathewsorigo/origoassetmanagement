import { parseMoney, validatePeriod } from "@/lib/validation";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Search,
  X,
  PackageSearch,
  SlidersHorizontal,
  Download,
  QrCode,
  Tags,
  FileSpreadsheet,
  Trash2,
} from "lucide-react";
import { SortableHead, TablePagination } from "@/components/data-table-ui";
import { useRemoteList } from "@/hooks/useRemoteList";
import { QueryError } from "@/components/query-error";
import { useColumns, useSavedViews, useViewMode } from "@/hooks/useTableView";
import { ViewToggle } from "@/components/view-toggle";
import { ColumnPicker } from "@/components/column-picker";
import { SavedViews } from "@/components/saved-views";
import { AssetCardGrid } from "@/components/asset-card-grid";
import { EmptyState } from "@/components/empty-state";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { AssetIcon, SourceBadge } from "@/components/asset-visual";
import { AssetDetailPanel } from "@/components/asset-detail-panel";
import { RowActions } from "@/components/row-actions";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { TagPicker } from "@/components/tag-picker";
import { TagBadge } from "@/components/tag-badge";
import { useAssetTags, useTags } from "@/lib/tags";
import { exportToCsv, openQrSheet } from "@/lib/export";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { archiveEntities } from "@/lib/entity-delete";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useRoles, useSession, isOperator } from "@/hooks/useAuth";
import { assetStatusLabel, assetTypeLabel, formatDate, formatMoney } from "@/lib/format";
import { logAudit } from "@/lib/audit";
import { exportToExcel } from "@/lib/excel";
import { BitdefenderStatus } from "@/components/bitdefender-status";
import { Switch } from "@/components/ui/switch";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  checkinFilterLabel,
  checkinFilterQuery,
  checkinState,
  mergeLocations,
} from "@/lib/asset-alerts";
import { dashboardSummaryOptions } from "@/lib/dashboard";

export const Route = createFileRoute("/_authenticated/ativos/")({
  head: () => ({
    meta: [
      { title: "Ativos · Órigo Ativos" },
      {
        name: "description",
        content: "Inventário de notebooks e celulares alugados, com série, modelo e situação.",
      },
      { property: "og:title", content: "Ativos · Órigo Ativos" },
      { property: "og:description", content: "Inventário de equipamentos da Órigo Energia." },
    ],
  }),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    situacao?: string | undefined;
    busca?: string | undefined;
    protecao?: "com" | "sem" | undefined;
    checkin?: string | undefined;
    local?: string | undefined;
    fornecedor?: string | undefined;
    titular?: "inativo" | undefined;
  } => ({
    busca: typeof search["busca"] === "string" ? search["busca"] : undefined,
    protecao:
      search["protecao"] === "com" || search["protecao"] === "sem" ? search["protecao"] : undefined,
    // "?checkin=30" is parsed as a number by the router, so compare as text.
    checkin: Object.hasOwn(checkinFilterLabel, String(search["checkin"] ?? ""))
      ? String(search["checkin"])
      : undefined,
    local: typeof search["local"] === "string" && search["local"] ? search["local"] : undefined,
    fornecedor:
      typeof search["fornecedor"] === "string" && search["fornecedor"]
        ? search["fornecedor"]
        : undefined,
    titular: search["titular"] === "inativo" ? "inativo" : undefined,
    situacao:
      typeof search["situacao"] === "string" && Object.hasOwn(assetStatusLabel, search["situacao"])
        ? search["situacao"]
        : undefined,
  }),
  component: Ativos,
});

const emptyForm = {
  asset_type: "notebook",
  brand: "",
  model: "",
  serial_number: "",
  patrimony: "",
  imei: "",
  supplier: "Simpress",
  contract_number: "",
  status: "disponivel",
  condition: "",
  location: "",
  last_seen_location: "",
  bitdefender_installed: false,
  monthly_cost: "",
  lease_start: "",
  lease_end: "",
  notes: "",
};

function CheckinCell({ value, inUse }: { value: string | null; inUse: boolean }) {
  const state = checkinState(value);
  if (state === "nunca")
    return (
      <span className={inUse ? "font-medium text-destructive" : "text-muted-foreground"}>
        {inUse ? "Nunca" : "—"}
      </span>
    );
  return (
    <span
      title={
        state === "ok" ? undefined : state === "critico" ? "Mais de 90 dias" : "Mais de 30 dias"
      }
      className={cn(
        state === "ok" && "text-muted-foreground",
        state === "atrasado" && "rounded bg-warning/25 px-1.5 py-0.5 font-medium text-foreground",
        state === "critico" && "font-medium text-destructive",
      )}
    >
      {formatDate(value)}
    </span>
  );
}

function Ativos() {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const { data: roles } = useRoles(user);
  const canEdit = isOperator(roles);
  const { situacao, busca, protecao, checkin, local, fornecedor, titular } = Route.useSearch();
  const isMobile = useIsMobile();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [protFilter, setProtFilter] = useState<string>(protecao ?? "todos");
  useEffect(() => setProtFilter(protecao ?? "todos"), [protecao]);
  const [checkinFilter, setCheckinFilter] = useState(checkin ?? "todos");
  useEffect(() => setCheckinFilter(checkin ?? "todos"), [checkin]);
  const [localFilter, setLocalFilter] = useState(local ?? "todos");
  useEffect(() => setLocalFilter(local ?? "todos"), [local]);
  const [supplierFilter, setSupplierFilter] = useState(fornecedor ?? "todos");
  useEffect(() => setSupplierFilter(fornecedor ?? "todos"), [fornecedor]);
  const [holderFilter, setHolderFilter] = useState<string>(titular ?? "todos");
  useEffect(() => setHolderFilter(titular ?? "todos"), [titular]);
  const [term, setTerm] = useState(busca ?? "");
  useEffect(() => setTerm(busca ?? ""), [busca]);

  const [statusFilter, setStatusFilter] = useState(situacao ?? "todos");
  useEffect(() => setStatusFilter(situacao ?? "todos"), [situacao]);
  const [archived, setArchived] = useState(false);
  const [typeFilter, setTypeFilter] = useState("todos");
  const [tagFilter, setTagFilter] = useState("todas");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<"view" | "edit">("view");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [tagTarget, setTagTarget] = useState<string[] | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
    serial: string;
  } | null>(null);

  const { mode: viewMode, setMode: setViewMode } = useViewMode("ativos");
  const columns = useColumns("ativos", [
    { id: "equipamento", label: "Equipamento", locked: true },
    { id: "usuario", label: "Usuário atual" },
    { id: "fornecedor", label: "Fornecedor" },
    { id: "locacao", label: "Locação", defaultHidden: true },
    { id: "checkin", label: "Último check-in" },
    { id: "ultima_localidade", label: "Última localidade", defaultHidden: true },
    { id: "protecao", label: "Proteção" },
    { id: "situacao", label: "Situação", locked: true },
  ]);
  const savedViews = useSavedViews("ativos");
  const visibleColumns = columns.columns.filter((c) => columns.isVisible(c.id));
  const currentFilters = {
    term,
    tipo: typeFilter,
    situacao: statusFilter,
    etiqueta: tagFilter,
    protecao: protFilter,
    checkin: checkinFilter,
    local: localFilter,
    fornecedor: supplierFilter,
    titular: holderFilter,
  };
  const extraFilterCount =
    [
      typeFilter,
      statusFilter,
      protFilter,
      checkinFilter,
      localFilter,
      supplierFilter,
      holderFilter,
    ].filter((v) => v !== "todos").length + (tagFilter !== "todas" ? 1 : 0);

  const summary = useQuery(dashboardSummaryOptions);
  const locationOptions = useMemo(
    () => mergeLocations(summary.data?.locations ?? []),
    [summary.data],
  );
  const vendors = useQuery({
    queryKey: ["vendors", "names"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vendors").select("name").order("name");
      if (error) throw error;
      return data.map((v) => v.name);
    },
  });
  const supplierOptions = useMemo(() => {
    const names = new Set(vendors.data ?? []);
    if (supplierFilter !== "todos") names.add(supplierFilter);
    return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [vendors.data, supplierFilter]);

  const conditions = useMemo(() => {
    const checkinQuery = checkinFilterQuery(checkinFilter);
    const where = [...checkinQuery.where];
    if (localFilter === "sem") where.push(["effective_location", "is", "null"]);
    else if (localFilter !== "todos") where.push(["effective_location", "ilike", localFilter]);
    if (holderFilter === "inativo") where.push(["holder_status", "neq", "ativo"]);
    return { where, or: checkinQuery.or };
  }, [checkinFilter, localFilter, holderFilter]);

  function applyView(filters: Record<string, string>) {
    setTerm(filters["term"] ?? "");
    setTypeFilter(filters["tipo"] ?? "todos");
    setStatusFilter(filters["situacao"] ?? "todos");
    setTagFilter(filters["etiqueta"] ?? "todas");
    setProtFilter(filters["protecao"] ?? "todos");
    setCheckinFilter(filters["checkin"] ?? "todos");
    setLocalFilter(filters["local"] ?? "todos");
    setSupplierFilter(filters["fornecedor"] ?? "todos");
    setHolderFilter(filters["titular"] ?? "todos");
  }
  function clearFilters() {
    applyView({ term });
  }

  const { data: tagList } = useTags();
  const { data: assetTagMap } = useAssetTags();

  const list = useRemoteList({
    view: "assets_list",
    key: "assets",
    term,
    archived,
    filters: {
      status: statusFilter === "todos" ? "" : statusFilter,
      asset_type: typeFilter === "todos" ? "" : typeFilter,
      tag_ids: tagFilter === "todas" ? "" : tagFilter,
      bitdefender_installed: protFilter === "com" ? "true" : protFilter === "sem" ? "false" : "",
      supplier: supplierFilter === "todos" ? "" : supplierFilter,
    },
    where: conditions.where,
    ...(conditions.or ? { or: conditions.or } : {}),
    defaultSort: "equipamento",
    columns: {
      equipamento: "model",
      usuario: "holder_name",
      fornecedor: "supplier",
      locacao: "lease_end",
      checkin: "intune_last_sync",
      ultima_localidade: "last_seen_location",
      situacao: "status",
      protecao: "bitdefender_installed",
    },
  });
  const { rows: assets, isLoading, table } = list;
  useEffect(() => setChecked(new Set()), [list.signature, table.page]);
  const filtered = assets;
  const pageRows = assets;
  const allChecked = pageRows.length > 0 && pageRows.every((a) => checked.has(a.id));

  const create = useMutation({
    mutationFn: async () => {
      if (!form.serial_number.trim()) throw new Error("Informe o número de série.");
      validatePeriod(form.lease_start, form.lease_end);
      const payload = {
        asset_type: form.asset_type as "notebook",
        brand: form.brand || null,
        model: form.model || null,
        serial_number: form.serial_number.trim(),
        patrimony: form.patrimony || null,
        imei: form.imei || null,
        supplier: form.supplier || null,
        contract_number: form.contract_number || null,
        status: form.status as "disponivel",
        condition: form.condition || null,
        location: form.location || null,
        last_seen_location: form.last_seen_location || null,
        bitdefender_installed: form.bitdefender_installed,
        monthly_cost: parseMoney(form.monthly_cost),
        lease_start: form.lease_start || null,
        lease_end: form.lease_end || null,
        notes: form.notes || null,
      };
      const { data, error } = await supabase.from("assets").insert(payload).select("id").single();
      if (error) throw error;
      await logAudit({
        action: "criar",
        entity: "assets",
        entityId: data.id,
        details: { serial_number: payload.serial_number },
      });
    },
    onSuccess: () => {
      toast.success("Ativo cadastrado.");
      setOpen(false);
      setForm({ ...emptyForm });
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeAsset = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      await archiveEntities("assets", [deleteTarget.id], archived);
    },
    onSuccess: () => {
      toast.success(archived ? "Ativo restaurado." : "Ativo arquivado.");
      if (deleteTarget?.id === selectedId) setSelectedId(null);
      setDeleteTarget(null);
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function toggleRow(id: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    setChecked((prev) => {
      const next = new Set(prev);
      if (allChecked) pageRows.forEach((a) => next.delete(a.id));
      else pageRows.forEach((a) => next.add(a.id));
      return next;
    });
  }

  function holderOf(asset: NonNullable<typeof assets>[number]) {
    const active = (
      asset.assignments as Array<{
        status: string;
        employee: { id: string; full_name: string } | null;
      }> | null
    )?.find((x) => x.status === "ativo");
    return active?.employee ?? null;
  }

  function rowsToExport(list: typeof filtered) {
    return list.map((a) => ({
      Tipo: assetTypeLabel[a.asset_type],
      Marca: a.brand,
      Modelo: a.model,
      Série: a.serial_number,
      Patrimônio: a.patrimony,
      IMEI: a.imei,
      Fornecedor: a.supplier,
      Situação: assetStatusLabel[a.status],
      Usuário: holderOf(a)?.full_name ?? "",
      Etiquetas: (assetTagMap?.get(a.id) ?? []).map((t) => t.name).join(", "),
      "Custo mensal": a.monthly_cost,
      "Fim da locação": a.lease_end,
      "Último check-in Intune": a.intune_last_sync,
      "Última localidade vista": a.last_seen_location,
      "Bitdefender instalado": a.bitdefender_installed ? "Sim" : "Não",
    }));
  }

  async function exportAll(kind: "xlsx" | "csv" | "qr") {
    try {
      const rows = kind === "qr" && checked.size ? selectedAssets : await list.loadAll();
      if (kind === "qr") await generateQr(rows);
      else if (kind === "xlsx") exportToExcel("ativos", rowsToExport(rows));
      else exportToCsv("ativos", rowsToExport(rows));
    } catch {
      toast.error("Não foi possível exportar. Tente novamente.");
    }
  }

  const selectedAssets = filtered.filter((a) => checked.has(a.id));

  async function generateQr(list: typeof filtered) {
    if (!list.length) {
      toast.error("Selecione ao menos um equipamento.");
      return;
    }
    await openQrSheet(
      list.map((a) => ({
        title: `${a.brand ?? ""} ${a.model ?? ""}`.trim() || a.serial_number,
        subtitle: `Série ${a.serial_number}${a.patrimony ? ` · Pat. ${a.patrimony}` : ""}`,
        value: `${window.location.origin}/qr/${a.id}`,
      })),
    );
  }

  const removeSelected = useMutation({
    mutationFn: async () => {
      await archiveEntities(
        "assets",
        selectedAssets.map((a) => a.id),
        archived,
      );
    },
    onSuccess: () => {
      toast.success(archived ? "Equipamentos restaurados." : "Equipamentos arquivados.");
      setChecked(new Set());
      setBulkDelete(false);
      setSelectedId(null);
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        breadcrumb="Equipamentos"
        title="Ativos"
        description="Notebooks e celulares alugados pela Simpress e demais fornecedores."
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download className="mr-2 size-4" /> Exportar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void exportAll("xlsx")}>
                  <FileSpreadsheet className="mr-2 size-4" /> Planilha XLSX
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void exportAll("csv")}>
                  <Download className="mr-2 size-4" /> Arquivo CSV
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void exportAll("qr")}>
                  <QrCode className="mr-2 size-4" /> Gerar QR Code
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canEdit && (
              <Button onClick={() => setOpen(true)}>
                <Plus className="mr-2 size-4" /> Novo ativo
              </Button>
            )}
          </>
        }
      />

      <Card className="p-4">
        <label className="mb-3 flex items-center gap-2 text-sm">
          <Checkbox checked={archived} onCheckedChange={(v) => setArchived(v === true)} /> Mostrar
          arquivados
        </label>
        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por série, modelo, patrimônio, usuário…"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            className="md:hidden"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal className="mr-2 size-4" /> Filtros
            {extraFilterCount > 0 && (
              <span className="ml-2 rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">
                {extraFilterCount}
              </span>
            )}
          </Button>
        </div>
        <div
          className={cn(
            "mt-3 grid-cols-2 gap-2 md:grid md:grid-cols-4 md:gap-3 [&_button[role=combobox]]:w-full",
            filtersOpen ? "grid" : "hidden",
          )}
        >
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os tipos</SelectItem>
              {Object.entries(assetTypeLabel).map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as situações</SelectItem>
              {Object.entries(assetStatusLabel).map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={tagFilter} onValueChange={setTagFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as etiquetas</SelectItem>
              {(tagList ?? []).map((tag) => (
                <SelectItem key={tag.id} value={tag.id}>
                  {tag.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={protFilter} onValueChange={setProtFilter}>
            <SelectTrigger aria-label="Filtrar por Bitdefender">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Bitdefender: todos</SelectItem>
              <SelectItem value="com">Com Bitdefender</SelectItem>
              <SelectItem value="sem">Sem Bitdefender</SelectItem>
            </SelectContent>
          </Select>
          <Select value={checkinFilter} onValueChange={setCheckinFilter}>
            <SelectTrigger aria-label="Filtrar por último check-in">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Check-in: todos</SelectItem>
              {Object.entries(checkinFilterLabel).map(([v, l]) => (
                <SelectItem key={v} value={v}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={localFilter} onValueChange={setLocalFilter}>
            <SelectTrigger aria-label="Filtrar por localidade">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as localidades</SelectItem>
              <SelectItem value="sem">Sem localidade</SelectItem>
              {locationOptions.map((l) => (
                <SelectItem key={l.location} value={l.location}>
                  {l.location} ({l.total})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={supplierFilter} onValueChange={setSupplierFilter}>
            <SelectTrigger aria-label="Filtrar por fornecedor">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os fornecedores</SelectItem>
              {supplierOptions.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {table.total} {table.total === 1 ? "equipamento" : "equipamentos"}
          </span>
          {typeFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setTypeFilter("todos")}
            >
              {assetTypeLabel[typeFilter]} <X className="size-3" />
            </button>
          )}
          {statusFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setStatusFilter("todos")}
            >
              {assetStatusLabel[statusFilter]} <X className="size-3" />
            </button>
          )}
          {protFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setProtFilter("todos")}
            >
              {protFilter === "com" ? "Com Bitdefender" : "Sem Bitdefender"}{" "}
              <X className="size-3" />
            </button>
          )}
          {checkinFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setCheckinFilter("todos")}
            >
              {checkinFilterLabel[checkinFilter]} <X className="size-3" />
            </button>
          )}
          {localFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setLocalFilter("todos")}
            >
              {localFilter === "sem" ? "Sem localidade" : localFilter} <X className="size-3" />
            </button>
          )}
          {supplierFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setSupplierFilter("todos")}
            >
              {supplierFilter} <X className="size-3" />
            </button>
          )}
          {holderFilter !== "todos" && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setHolderFilter("todos")}
            >
              Com colaborador inativo <X className="size-3" />
            </button>
          )}
          {extraFilterCount > 1 && (
            <button className="text-xs text-muted-foreground underline" onClick={clearFilters}>
              Limpar filtros
            </button>
          )}
          {term && (
            <button
              className="inline-flex items-center gap-1 rounded-full border bg-primary/10 px-2.5 py-0.5 text-xs text-primary transition-colors hover:bg-primary/20"
              onClick={() => setTerm("")}
            >
              “{term}” <X className="size-3" />
            </button>
          )}
          <div className="ml-auto hidden items-center gap-2 md:flex">
            <SavedViews
              views={savedViews.views}
              current={currentFilters}
              onSave={savedViews.save}
              onRemove={savedViews.remove}
              onApply={applyView}
            />
            <ColumnPicker
              columns={columns.columns}
              isVisible={columns.isVisible}
              onToggle={columns.toggle}
              onReset={columns.reset}
            />
            <ViewToggle mode={viewMode} onChange={setViewMode} />
          </div>
        </div>

        {list.isError ? (
          <QueryError retry={list.refetch} />
        ) : viewMode === "cards" || isMobile ? (
          <div className="mt-3">
            {!isLoading && filtered.length === 0 ? (
              <EmptyState
                icon={PackageSearch}
                title="Nenhum equipamento encontrado"
                description="Ajuste os filtros ou cadastre um novo equipamento."
              />
            ) : (
              <AssetCardGrid
                items={pageRows}
                selectedId={selectedId}
                checked={checked}
                onOpen={(id) => setSelectedId(id)}
                onToggleCheck={toggleRow}
                tagsOf={(id) => assetTagMap?.get(id) ?? []}
                holderOf={(id) => {
                  const row = pageRows.find((x) => x.id === id);
                  return row ? (holderOf(row)?.full_name ?? null) : null;
                }}
                actions={(item) =>
                  canEdit ? (
                    <RowActions
                      deleteLabel={archived ? "Restaurar" : "Arquivar"}
                      onEdit={() => {
                        setPanelMode("edit");
                        setSelectedId(item.id);
                      }}
                      onDelete={() =>
                        setDeleteTarget({
                          id: item.id,
                          title:
                            `${item.brand ?? ""} ${item.model ?? ""}`.trim() || item.serial_number,
                          serial: item.serial_number,
                        })
                      }
                      extra={[
                        { label: "Etiquetas", icon: Tags, onSelect: () => setTagTarget([item.id]) },
                      ]}
                    />
                  ) : null
                }
              />
            )}
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allChecked}
                      onCheckedChange={togglePage}
                      aria-label="Selecionar todos"
                    />
                  </TableHead>
                  {visibleColumns.map(({ id: columnKey, label }) => (
                    <SortableHead
                      key={columnKey}
                      columnKey={columnKey}
                      label={label}
                      sortKey={table.sortKey}
                      sortDir={table.sortDir}
                      onToggle={table.toggleSort}
                    />
                  ))}
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={`s-${i}`}>
                      {Array.from({ length: visibleColumns.length + 2 }).map((__, j) => (
                        <TableCell key={j}>
                          <Skeleton className="h-4 w-full max-w-40" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                {!isLoading && filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={visibleColumns.length + 2} className="py-8">
                      <EmptyState
                        icon={PackageSearch}
                        title="Nenhum equipamento encontrado"
                        description="Ajuste os filtros ou cadastre um novo equipamento."
                      />
                    </TableCell>
                  </TableRow>
                )}
                {pageRows.map((a, index) => {
                  const holder = holderOf(a);
                  const selected = selectedId === a.id;
                  const tags = assetTagMap?.get(a.id) ?? [];
                  return (
                    <TableRow
                      key={a.id}
                      onClick={() => setSelectedId(a.id)}
                      style={{ animationDelay: `${Math.min(index, 12) * 25}ms` }}
                      className={cn(
                        "cursor-pointer animate-in fade-in-0 slide-in-from-bottom-1 transition-colors",
                        selected && "bg-primary/[0.07] hover:bg-primary/10",
                      )}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={checked.has(a.id)}
                          onCheckedChange={() => toggleRow(a.id)}
                          aria-label="Selecionar equipamento"
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <AssetIcon type={a.asset_type} model={a.model} />
                          <div className="min-w-0">
                            <p
                              className={cn(
                                "truncate font-medium text-foreground transition-colors",
                                selected && "text-primary",
                              )}
                            >
                              {`${a.brand ?? ""} ${a.model ?? ""}`.trim() || a.serial_number}
                            </p>
                            <p className="whitespace-nowrap text-xs text-muted-foreground">
                              {assetTypeLabel[a.asset_type]} · Série {a.serial_number}
                              {a.patrimony ? ` · Pat. ${a.patrimony}` : ""}
                            </p>
                            {tags.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {tags.map((tag) => (
                                  <TagBadge key={tag.id} tag={tag} />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      {columns.isVisible("usuario") && (
                        <TableCell className="text-[13px]">
                          {holder ? (
                            holder.full_name
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                      {columns.isVisible("fornecedor") && (
                        <TableCell className="text-[13px]">{a.supplier ?? "—"}</TableCell>
                      )}
                      {columns.isVisible("locacao") && (
                        <TableCell className="num text-xs text-muted-foreground">
                          {a.lease_end ? `até ${formatDate(a.lease_end)}` : "—"}
                        </TableCell>
                      )}
                      {columns.isVisible("checkin") && (
                        <TableCell className="num whitespace-nowrap text-xs">
                          <CheckinCell value={a.intune_last_sync} inUse={a.status === "em_uso"} />
                        </TableCell>
                      )}
                      {columns.isVisible("ultima_localidade") && (
                        <TableCell className="max-w-40 truncate text-[13px]">
                          {a.last_seen_location ?? "—"}
                        </TableCell>
                      )}
                      {columns.isVisible("protecao") && (
                        <TableCell>
                          <BitdefenderStatus installed={a.bitdefender_installed} />
                        </TableCell>
                      )}
                      {columns.isVisible("situacao") && (
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge value={a.status} />
                            <SourceBadge intuneDeviceId={a.intune_device_id} />
                          </div>
                        </TableCell>
                      )}
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        {canEdit && (
                          <RowActions
                            deleteLabel={archived ? "Restaurar" : "Arquivar"}
                            onEdit={() => {
                              setPanelMode("edit");
                              setSelectedId(a.id);
                            }}
                            onDelete={() =>
                              setDeleteTarget({
                                id: a.id,
                                title:
                                  `${a.brand ?? ""} ${a.model ?? ""}`.trim() || a.serial_number,
                                serial: a.serial_number,
                              })
                            }
                            extra={[
                              {
                                label: "Etiquetas",
                                icon: Tags,
                                onSelect: () => setTagTarget([a.id]),
                              },
                              {
                                label: "Gerar QR Code",
                                icon: QrCode,
                                onSelect: () => generateQr([a]),
                              },
                            ]}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <TablePagination
          className="-mx-4 mt-3 px-4"
          noun="equipamentos"
          total={table.total}
          rangeStart={table.rangeStart}
          rangeEnd={table.rangeEnd}
          page={table.page}
          pageCount={table.pageCount}
          pageSize={table.pageSize}
          onPageChange={table.setPage}
          onPageSizeChange={table.setPageSize}
        />
      </Card>

      <BulkActionBar
        count={checked.size}
        total={table.total}
        noun="equipamentos"
        onClear={() => setChecked(new Set())}
      >
        {canEdit && (
          <Button size="sm" variant="secondary" onClick={() => setTagTarget([...checked])}>
            <Tags className="mr-1.5 size-4" /> Etiquetas
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => generateQr(selectedAssets)}>
          <QrCode className="mr-1.5 size-4" /> QR Code
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => exportToExcel("ativos-selecionados", rowsToExport(selectedAssets))}
        >
          <FileSpreadsheet className="mr-1.5 size-4" /> Exportar
        </Button>
        {canEdit && (
          <Button size="sm" variant="destructive" onClick={() => setBulkDelete(true)}>
            <Trash2 className="mr-1.5 size-4" /> {archived ? "Restaurar" : "Arquivar"}
          </Button>
        )}
      </BulkActionBar>

      <TagPicker
        assetIds={tagTarget ?? []}
        open={!!tagTarget}
        onOpenChange={(v) => !v && setTagTarget(null)}
      />

      <AlertDialog open={bulkDelete} onOpenChange={setBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {archived ? "Restaurar" : "Arquivar"} {checked.size} equipamentos?
            </AlertDialogTitle>
            <AlertDialogDescription>
              O histórico, os termos e os documentos serão preservados. Equipamentos com vínculo
              ativo precisam da devolução registrada antes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={removeSelected.isPending}
              onClick={(e) => {
                e.preventDefault();
                removeSelected.mutate();
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AssetDetailPanel
        key={selectedId}
        assetId={selectedId}
        initialMode={panelMode}
        onOpenChange={(v) => {
          if (!v) {
            setSelectedId(null);
            setPanelMode("view");
          }
        }}
        onNavigate={(dir) => {
          const i = filtered.findIndex((a) => a.id === selectedId);
          if (i < 0) return;
          const next = filtered[i + dir];
          if (next) setSelectedId(next.id);
        }}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {archived ? "Restaurar" : "Arquivar"} equipamento?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.title} · série {deleteTarget?.serial}. O histórico, os termos e os
              documentos serão preservados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={removeAsset.isPending}
              onClick={(e) => {
                e.preventDefault();
                removeAsset.mutate();
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Novo ativo</DialogTitle>
            <DialogDescription>
              Cadastre o equipamento com os dados do contrato de locação.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={"qa-ativosindextsx-32325-"}>Tipo</Label>
              <Select
                value={form.asset_type}
                onValueChange={(v) => setForm({ ...form, asset_type: v })}
              >
                <SelectTrigger id={"qa-ativosindextsx-32325-"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(assetTypeLabel).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={"qa-ativosindextsx-32960-"}>Situação</Label>
              <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                <SelectTrigger id={"qa-ativosindextsx-32960-"}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(assetStatusLabel)
                    .filter(([v]) => v !== "em_uso")
                    .map(([v, l]) => (
                      <SelectItem key={v} value={v}>
                        {l}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {(
              [
                ["brand", "Marca"],
                ["model", "Modelo"],
                ["serial_number", "Número de série *"],
                ["patrimony", "Patrimônio"],
                ["imei", "IMEI (celulares)"],
                ["supplier", "Fornecedor"],
                ["contract_number", "Contrato"],
                ["location", "Localidade"],
                ["last_seen_location", "Última localidade vista"],
                ["condition", "Condição"],
                ["monthly_cost", "Custo mensal (R$)"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={"qa-ativosindextsx-34176-" + encodeURIComponent(String(label))}>
                  {label}
                </Label>
                <Input
                  id={"qa-ativosindextsx-34176-" + encodeURIComponent(String(label))}
                  value={form[key]}
                  inputMode={key === "monthly_cost" ? "decimal" : undefined}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                />
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
              <div>
                <Label htmlFor="new-bitdefender">Bitdefender instalado</Label>
                <p className="text-xs text-muted-foreground">
                  Estado detectado no último sincronismo.
                </p>
              </div>
              <Switch
                id="new-bitdefender"
                checked={form.bitdefender_installed}
                onCheckedChange={(checked) => setForm({ ...form, bitdefender_installed: checked })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={"qa-ativosindextsx-35140-"}>Início da locação</Label>
              <Input
                id={"qa-ativosindextsx-35140-"}
                type="date"
                value={form.lease_start}
                onChange={(e) => setForm({ ...form, lease_start: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={"qa-ativosindextsx-35437-"}>Fim da locação</Label>
              <Input
                id={"qa-ativosindextsx-35437-"}
                type="date"
                value={form.lease_end}
                onChange={(e) => setForm({ ...form, lease_end: e.target.value })}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={"qa-ativosindextsx-35741-"}>Observações</Label>
              <Textarea
                id={"qa-ativosindextsx-35741-"}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              Salvar ativo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
