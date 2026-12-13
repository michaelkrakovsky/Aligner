import Link from "next/link";

export type TopNavPage = "journeys" | "members" | "organizations";

/** The bar across the top of every signed-in page. */
export function TopNav({
  organizationId,
  current,
}: {
  /** The organization being worked in; its members are one click away. */
  organizationId: string;
  current: TopNavPage;
}) {
  const links: { page: TopNavPage; label: string; href: string }[] = [
    { page: "journeys", label: "Journeys", href: "/maps" },
    { page: "members", label: "Members", href: `/orgs/${organizationId}` },
    { page: "organizations", label: "Organizations", href: "/orgs" },
  ];

  return (
    <nav
      aria-label="Main"
      className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 sm:gap-6 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <Link href="/maps" className="text-lg font-semibold tracking-tight">
        Aligner
      </Link>
      <ul className="flex items-center gap-1">
        {links.map(({ page, label, href }) => (
          <li key={page}>
            <Link
              href={href}
              aria-current={page === current ? "page" : undefined}
              className={`rounded-md px-2 py-1.5 text-sm font-medium sm:px-3 ${
                page === current
                  ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-50"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
