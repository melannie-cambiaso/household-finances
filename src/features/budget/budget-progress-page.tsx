import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { db } from "@/db";
import { getBudgetProgress } from "@/features/budget/service";
import { formatMonthLabel, parseMonthParam, shiftMonth, todayIn } from "@/shared/dates";
import { getAllowedSession } from "@/features/auth/session";

import { BudgetTabs } from "./budget-tabs";
import { ProgressSection } from "./progress-section";

const TIME_ZONE = "America/Santiago";

type SearchParams = Promise<{ month?: string | string[] }>;

const pillClass =
  "rounded-full border border-line px-4 py-1 text-sm text-muted transition-colors hover:bg-surface hover:text-text";

export default function BudgetProgressPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<p className="p-8">Loading...</p>}>
      <BudgetProgressContent searchParams={searchParams} />
    </Suspense>
  );
}

async function BudgetProgressContent({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await getAllowedSession();
  if (!session) redirect("/login");

  const householdId = session.user.householdId;
  if (!householdId) {
    return <p className="p-8">Your account is not linked to a household.</p>;
  }

  // The current date is read after the session, which makes this render dynamic.
  const today = todayIn(TIME_ZONE);
  const { month: monthParam } = await searchParams;
  const month = parseMonthParam(
    typeof monthParam === "string" ? monthParam : undefined,
    today,
  );

  const report = await getBudgetProgress(db, householdId, month);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-8 py-6">
        <div>
          <h1 className="text-3xl">Budget progress</h1>
          <p className="text-sm text-muted">Spending so far against the plan</p>
        </div>
        <nav aria-label="Month" className="flex items-center gap-3">
          <Link
            href={`/budget/progress?month=${shiftMonth(month, -1).slice(0, 7)}`}
            className={pillClass}
          >
            ← Previous
          </Link>
          <span className="min-w-36 text-center text-xl">
            {formatMonthLabel(month)}
          </span>
          <Link
            href={`/budget/progress?month=${shiftMonth(month, 1).slice(0, 7)}`}
            className={pillClass}
          >
            Next →
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
        <BudgetTabs month={month} current="progress" />
        <ProgressSection report={report} />
      </main>
    </>
  );
}
