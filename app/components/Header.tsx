"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense } from "react";

import { useAppState } from "./AppState";
import { Icon, type IconName, Logo } from "./Icon";
import { WalletButton } from "./WalletButton";

const pages: { name: string; icon: IconName; href: string }[] = [
  { name: "Markets", icon: "grid", href: "/" },
  { name: "Portfolio", icon: "pulse", href: "/portfolio" },
  { name: "Resolve", icon: "shield", href: "/resolve" },
  { name: "Create", icon: "plus", href: "/create" },
];

/** The page a path belongs to: a market's page is part of Markets. */
const pageOf = (path: string) =>
  pages.find(({ href }) => href !== "/" && path.startsWith(href)) ?? pages[0];

export function Header() {
  return (
    <header className="flex items-center gap-10 border-line px-10 max-md:justify-between max-md:px-[18px] max-md:pt-4 max-md:pb-3.5 md:h-[68px] md:border-b md:bg-paper">
      <Link
        href="/"
        className="flex items-center gap-2.5 text-[19px] font-bold tracking-[-0.02em] md:text-lg"
      >
        <Logo />
        Foresight
      </Link>
      <nav className="flex gap-7 text-[14.5px] text-slate max-md:hidden">
        {/* A market's address isn't known while prerendering its page. */}
        <Suspense fallback={<NavLinks />}>
          <CurrentNavLinks />
        </Suspense>
      </nav>
      <Search className="h-10 max-w-[360px] flex-1 bg-fog max-md:hidden" />
      <div className="md:ml-auto">
        <WalletButton />
      </div>
    </header>
  );
}

function CurrentNavLinks() {
  return <NavLinks current={pageOf(usePathname()).name} />;
}

function NavLinks({ current }: { current?: string }) {
  return pages.map(({ name, href }) => (
    <Link
      key={name}
      href={href}
      aria-current={name === current ? "page" : undefined}
      className="hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
    >
      {name}
    </Link>
  ));
}

export function Search({ className }: { className: string }) {
  const { search, setSearch } = useAppState();
  const router = useRouter();
  return (
    <label
      className={`flex items-center gap-2.5 rounded-full px-4 text-faint focus-within:outline-2 focus-within:outline-yes ${className}`}
    >
      <Icon name="search" />
      <input
        type="search"
        aria-label="Search markets"
        placeholder="Search markets"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          if (window.location.pathname !== "/") router.push("/");
        }}
        className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-faint"
      />
    </label>
  );
}

/** Bottom navigation on phones, on the pages it leads to. */
export function TabBar() {
  const current = pageOf(usePathname());
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-paper pt-2.5 pb-[max(14px,env(safe-area-inset-bottom))] text-[11.5px] text-faint md:hidden">
      {pages.map((page) => (
        <Link
          key={page.name}
          href={page.href}
          aria-current={page === current ? "page" : undefined}
          className="grid justify-items-center gap-1 aria-[current=page]:font-semibold aria-[current=page]:text-ink"
        >
          <Icon name={page.icon} size={22} />
          {page.name}
        </Link>
      ))}
    </nav>
  );
}
