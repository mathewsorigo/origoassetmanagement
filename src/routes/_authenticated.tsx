import { toast } from "sonner";
import { OrigoSimbolo } from "@/components/brand-logo";
import {
  createFileRoute,
  Outlet,
  Link,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Laptop,
  Users,
  Link2,
  FileSignature,
  FileText,
  ClipboardCheck,
  Upload,
  Plug,
  Settings,
  ShieldCheck,
  ScrollText,
  LogOut,
  Menu,
  Loader2,
  Plus,
  Tags,
  X,
  Moon,
  Sun,
} from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlobalSearch } from "@/components/global-search";
import { TagPicker } from "@/components/tag-picker";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useProfile, useRoles, useSession, isManager, isOperator, isAdmin } from "@/hooks/useAuth";
import { roleLabel } from "@/lib/format";
import { rememberPendingQr } from "@/lib/pending-qr";
import { setAuthNotice } from "@/lib/auth-notice";
import { RealtimeSync } from "@/components/realtime-sync";
import { exitLocalPreview, hasLocalPreviewData, isLocalPreview } from "@/lib/local-preview";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  component: AuthenticatedLayout,
});

const navItems = [
  { to: "/painel", label: "Painel", icon: LayoutDashboard, need: "any" },
  { to: "/ativos", label: "Ativos", icon: Laptop, need: "any" },
  { to: "/pessoas", label: "Pessoas", icon: Users, need: "manager" },
  { to: "/vinculos", label: "Vínculos", icon: Link2, need: "any" },
  { to: "/termos", label: "Termos", icon: FileSignature, need: "any" },
  { to: "/contratos", label: "Contratos", icon: FileText, need: "manager" },
  { to: "/inventario", label: "Inventário", icon: ClipboardCheck, need: "manager" },
  { to: "/importacao", label: "Importar", icon: Upload, need: "operator" },
  { to: "/integracoes", label: "Integrar", icon: Plug, need: "manager" },
  { to: "/administracao", label: "Acessos", icon: ShieldCheck, need: "admin" },
  { to: "/configuracoes", label: "Config.", icon: Settings, need: "any" },
  { to: "/auditoria", label: "Auditoria", icon: ScrollText, need: "manager" },
] as const;

function AuthenticatedLayout() {
  const { session, user, loading } = useSession();
  const { theme, toggle: toggleTheme } = useTheme();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const rolesQuery = useRoles(user);
  const profileQuery = useProfile(user);
  const roles = rolesQuery.data;
  const profile = profileQuery.data;
  const [open, setOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const { data: pendingCount = 0 } = useQuery({
    queryKey: ["agreements-pending-count"],
    enabled: !!session,
    queryFn: async () => {
      const settings = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "termos")
        .maybeSingle();
      if (settings.error) throw settings.error;
      const prefs = (settings.data?.value ?? {}) as Record<string, unknown>;
      if (prefs["lembrete_ativo"] === false) return 0;
      const days = Number(prefs["lembrete_dias"]) > 0 ? Number(prefs["lembrete_dias"]) : 3;
      const cutoff = new Date(Date.now() - days * 86400000).toISOString();
      const { count, error } = await supabase
        .from("agreements")
        .select("id", { count: "exact", head: true })
        .in("status", ["rascunho", "enviado", "visualizado"])
        .or("and(sent_at.is.null,created_at.lt." + cutoff + "),sent_at.lt." + cutoff);
      if (error) throw error;
      return count ?? 0;
    },
  });

  useEffect(() => {
    if (!loading && !session) {
      rememberPendingQr(window.location.pathname);
      navigate({ to: "/auth", replace: true });
    }
  }, [loading, session, navigate]);

  // Só entram contas @origoenergia.com.br previamente liberadas e ativas.
  useEffect(() => {
    if (loading || !session || !user) return;
    if (!rolesQuery.isFetched || !profileQuery.isFetched) return;

    const email = (user.email ?? "").toLowerCase();
    const wrongDomain = !email.endsWith("@origoenergia.com.br");
    const noAccess = (rolesQuery.data ?? []).length === 0;
    const disabled = profileQuery.data?.status === "desativado";
    if (!wrongDomain && !noAccess && !disabled) return;

    const reason = wrongDomain
      ? "Use sua conta corporativa @origoenergia.com.br."
      : disabled
        ? "Sua conta está desativada. Fale com um administrador."
        : "Seu e-mail ainda não foi liberado por um administrador.";

    void (async () => {
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      setAuthNotice(reason);
      toast.error("Acesso não autorizado", { description: reason });
      navigate({ to: "/auth", replace: true });
    })();
  }, [
    loading,
    session,
    user,
    rolesQuery.isFetched,
    rolesQuery.data,
    profileQuery.isFetched,
    profileQuery.data,
    queryClient,
    navigate,
  ]);

  async function signOut() {
    if (isLocalPreview()) {
      exitLocalPreview();
      return;
    }
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    router.invalidate();
    navigate({ to: "/auth", replace: true });
  }

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  const visible = navItems.filter((item) => {
    if (item.need === "any") return true;
    if (item.need === "manager") return isManager(roles);
    if (item.need === "operator") return isOperator(roles);
    return isAdmin(roles);
  });

  const canEdit = isOperator(roles);
  const initials = (profile?.full_name ?? user?.email ?? "U")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {!isLocalPreview() && <RealtimeSync />}
      {/* Trilha de ícones */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[92px] shrink-0 flex-col bg-sidebar text-sidebar-foreground shadow-[var(--shadow-elevated)] transition-transform duration-300 lg:relative lg:translate-x-0 lg:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-center border-b border-sidebar-border">
          <Link to="/painel" onClick={() => setOpen(false)} aria-label="Painel">
            <OrigoSimbolo />
          </Link>
          <button
            aria-label="Fechar menu"
            className="absolute right-2 top-5 text-sidebar-foreground/70 lg:hidden"
            onClick={() => setOpen(false)}
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2 py-3">
          {visible.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              activeProps={{
                className: "bg-sidebar-accent text-sidebar-accent-foreground before:opacity-100",
              }}
              className="group relative flex flex-col items-center gap-1 overflow-hidden rounded-xl px-1 py-2.5 text-[10.5px] font-medium text-sidebar-foreground/80 transition-all duration-200 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary before:opacity-0 before:transition-opacity hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground"
            >
              <span className="relative">
                <item.icon className="size-[22px] transition-transform duration-200 group-hover:scale-110" />
                {item.to === "/termos" && pendingCount > 0 && (
                  <span className="absolute -right-2 -top-1.5 min-w-4 rounded-full bg-sidebar-primary px-1 text-center text-[9px] font-bold leading-4 text-sidebar-primary-foreground">
                    {pendingCount}
                  </span>
                )}
              </span>
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {open && (
        <button
          aria-label="Fechar menu"
          className="fixed inset-0 z-30 bg-foreground/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {isLocalPreview() && (
          <div
            className="flex shrink-0 items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-xs text-amber-950"
            role="status"
          >
            <span>
              Demonstração local ·{" "}
              {hasLocalPreviewData()
                ? "Cópia do banco · Somente consulta"
                : "Prévia visual com dados vazios · Alterações não são salvas"}
            </span>
            <button className="shrink-0 font-medium underline" onClick={exitLocalPreview}>
              Sair da demonstração
            </button>
          </div>
        )}
        {/* Barra superior */}
        <header className="z-20 flex h-16 shrink-0 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Abrir menu"
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" />
          </Button>

          <div className="min-w-0 max-w-xl flex-1">
            <GlobalSearch />
          </div>

          <div className="ml-auto flex items-center gap-2">
            {canEdit && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm">
                    <Plus className="mr-1.5 size-4" /> Novo
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Cadastrar</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate({ to: "/ativos" })}>
                    <Laptop className="mr-2 size-4" /> Equipamento
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate({ to: "/pessoas" })}>
                    <Users className="mr-2 size-4" /> Colaborador
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate({ to: "/vinculos" })}>
                    <Link2 className="mr-2 size-4" /> Vínculo
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button
              variant="outline"
              size="icon"
              aria-label="Etiquetas"
              onClick={() => setTagsOpen(true)}
            >
              <Tags className="size-4" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="flex size-9 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary ring-1 ring-primary/25 transition-transform hover:scale-105"
                  aria-label="Minha conta"
                >
                  {initials}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="space-y-0.5">
                  <p className="truncate text-sm">{profile?.full_name ?? user?.email}</p>
                  <p className="truncate text-[11px] font-normal text-muted-foreground">
                    {roles?.map((r) => roleLabel[r]).join(", ") || "Sem papel definido"}
                  </p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate({ to: "/painel" })}>
                  <LayoutDashboard className="mr-2 size-4" /> Painel
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate({ to: "/configuracoes" })}>
                  <Settings className="mr-2 size-4" /> Configurações
                </DropdownMenuItem>
                {isAdmin(roles) && (
                  <DropdownMenuItem onClick={() => navigate({ to: "/administracao" })}>
                    <ShieldCheck className="mr-2 size-4" /> Acessos
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    toggleTheme();
                  }}
                >
                  {theme === "dark" ? (
                    <Sun className="mr-2 size-4" />
                  ) : (
                    <Moon className="mr-2 size-4" />
                  )}
                  {theme === "dark" ? "Tema claro" : "Tema escuro"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut}>
                  <LogOut className="mr-2 size-4" /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      <TagPicker assetIds={[]} open={tagsOpen} onOpenChange={setTagsOpen} />
    </div>
  );
}
