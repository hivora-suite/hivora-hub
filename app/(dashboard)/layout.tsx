"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronDown, ScrollText, Home, LogOut, Menu, Newspaper, Settings, Shield, Users, Building2 } from "lucide-react";
import { Brand } from "@/components/brand";
import { Clock } from "@/components/shell/clock";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { nameOf, pendingStep, useAuth } from "@/hooks/useAuth";
import { useRss, useTodayCount } from "@/hooks/useRss";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/veille", label: "Veille", icon: Newspaper },
  { href: "/organisations", label: "Organisations", icon: Building2 },
];
const ADMIN_NAV = [
  { href: "/users", label: "Utilisateurs", icon: Users },
  { href: "/audit", label: "Journal", icon: ScrollText },
];
const ROLE_LABEL = { admin: "Administrateur", operator: "Opérateur", viewer: "Lecture seule" } as const;

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, isLoading, refresh } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const today = useTodayCount();
  const loadRss = useRss((s) => s.loadFromDb);

  useEffect(() => {
    loadRss();
  }, [loadRss]);
  // Only flips a boolean when crossing the threshold: no work per scroll frame.
  useEffect(() => {
    const onScroll = () => setScrolled(scrollY > 8);
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  // The session cookie decides: no account -> /login; temporary password or missing TOTP -> that step first.
  useEffect(() => {
    refresh();
  }, [refresh]);
  const step = user && pendingStep(user);
  useEffect(() => {
    if (!isLoading && !user) router.replace("/login/");
    else if (step) router.replace(step);
  }, [isLoading, user, step, router]);

  if (isLoading || !user || step) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
      </div>
    );
  }

  const nav = user.role === "admin" ? [...NAV, ...ADMIN_NAV] : NAV;
  const signOut = () => logout().then(() => router.replace("/login/"));

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 mx-auto w-full max-w-7xl px-4 pt-3 sm:px-6">
        <div
          className={cn(
            "surface flex h-14 items-center gap-4 rounded-2xl border px-3 transition-shadow duration-300 sm:px-4",
            scrolled && "shadow-[inset_0_1px_0_var(--highlight),var(--shadow-lg)]"
          )}
        >
          <Link href="/" aria-label="Hivora Hub, accueil" className="shrink-0">
            <Brand inline />
          </Link>

          <TopNav items={nav} pathname={pathname} />

          <div className="ml-auto flex items-center gap-2">
            <Clock className="mr-1 hidden text-sm text-muted-foreground lg:block" />
            <Button variant="ghost" size="icon" asChild className="relative">
              <Link href="/veille" aria-label={`Veille : ${today} nouveaux articles aujourd'hui`} title="Nouveaux articles aujourd'hui">
                <Bell className="size-5" />
                {today > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground tabular-nums">
                    {today > 99 ? "99+" : today}
                  </span>
                )}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="gap-2 px-2" aria-label="Menu du compte">
                  <Avatar className="size-7 ring-2 ring-primary/40 ring-offset-1 ring-offset-card">
                    <AvatarFallback>{nameOf(user).charAt(0).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-40 truncate text-sm sm:inline">{nameOf(user)}</span>
                  <ChevronDown className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-3 py-2 text-xs text-muted-foreground">
                  {user.displayName && <span className="block font-mono">{user.username}</span>}
                  {ROLE_LABEL[user.role]}
                </div>
                <DropdownMenuItem onClick={() => router.push("/settings/")}>
                  <Settings className="size-4" /> Paramètres
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push("/settings/?tab=security")}>
                  <Shield className="size-4" /> Mon compte
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut}>
                  <LogOut className="size-4" /> Déconnexion
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu">
              <Menu className="size-5" />
            </Button>
          </div>
        </div>
      </header>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent title="Hivora Hub" closeLabel="Fermer le menu" resizeLabel="Redimensionner">
          <nav aria-label="Navigation principale" className="grid gap-1">
            {nav.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(pathname, href) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm",
                  isActive(pathname, href) ? "bg-foreground font-medium text-background" : "text-muted-foreground hover:bg-muted"
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            ))}
          </nav>
        </SheetContent>
      </Sheet>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

/** Desktop tabs in a pill group; one honey pill slides to the active tab (transform + width only). */
function TopNav({ items, pathname }: { items: typeof NAV; pathname: string }) {
  const navRef = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
      setPill(active ? { x: active.offsetLeft, w: active.offsetWidth } : null);
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [pathname, items.length]);

  return (
    <nav ref={navRef} aria-label="Navigation principale" className="relative hidden items-center rounded-full border bg-background/60 p-1 md:flex">
      <span
        aria-hidden
        className="absolute inset-y-1 left-0 rounded-full bg-foreground transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ transform: `translateX(${pill?.x ?? 0}px)`, width: pill?.w ?? 0, opacity: pill ? 1 : 0 }}
      />
      {items.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors duration-200",
              active ? "text-background [&>svg]:text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="size-4" aria-hidden />
            <span className="hidden lg:inline">{label}</span>
            <span className="sr-only lg:hidden">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
