import Link from "next/link";

const TABS = [
  { key: "plan", label: "Plan", href: "/budget" },
  { key: "progress", label: "Progress", href: "/budget/progress" },
] as const;

export function BudgetTabs({
  month,
  current,
}: {
  month: string;
  current: (typeof TABS)[number]["key"];
}) {
  return (
    <nav aria-label="Budget views" className="flex items-center gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          // parseMonthParam only accepts YYYY-MM, not the first-of-month date.
          href={`${tab.href}?month=${month.slice(0, 7)}`}
          aria-current={tab.key === current ? "page" : undefined}
          className={`rounded-full px-4 py-1 text-sm transition-colors ${
            tab.key === current
              ? "bg-accent-soft text-accent"
              : "border border-line text-muted hover:bg-surface hover:text-text"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
