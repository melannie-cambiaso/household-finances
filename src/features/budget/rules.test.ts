import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  barWidth,
  buildProgressReport,
  fridaysInMonth,
  headroomNet,
  parseBudgetForm,
  perFridayPlanned,
  plannedTotals,
  progressOf,
  showsHeadroomSplit,
} from "./rules.ts";

const ITEM = "11111111-1111-4111-8111-111111111111";
const SOURCE = "22222222-2222-4222-8222-222222222222";

describe("fridaysInMonth", () => {
  it("counts the Fridays of a month", () => {
    assert.equal(fridaysInMonth("2026-10-01"), 5); // Oct 2, 9, 16, 23, 30
    assert.equal(fridaysInMonth("2026-11-01"), 4);
    assert.equal(fridaysInMonth("2026-05-01"), 5); // May 1, 8, 15, 22, 29
  });

  it("handles February in leap and non-leap years", () => {
    assert.equal(fridaysInMonth("2008-02-01"), 5); // leap, starts on a Friday: 1, 8, 15, 22, 29
    assert.equal(fridaysInMonth("2024-02-01"), 4); // leap: 2, 9, 16, 23
    assert.equal(fridaysInMonth("2027-02-01"), 4); // non-leap: 5, 12, 19, 26
  });
});

describe("perFridayPlanned", () => {
  it("is the rate times the Fridays of the month", () => {
    assert.equal(perFridayPlanned(50_000, "2026-10-01"), 250_000);
    assert.equal(perFridayPlanned(50_000, "2026-11-01"), 200_000);
  });

  it("is zero without a rate", () => {
    assert.equal(perFridayPlanned(null, "2026-10-01"), 0);
  });
});

describe("parseBudgetForm", () => {
  it("reads item and source amounts, treating blank as no line", () => {
    const result = parseBudgetForm([
      [`item:${ITEM}`, "12.500"],
      [`source:${SOURCE}`, ""],
    ]);
    assert.deepEqual(result, {
      ok: true,
      lines: [{ kind: "item", id: ITEM, plannedAmount: 12500 }],
    });
  });

  it("accepts zero as a planned amount", () => {
    const result = parseBudgetForm([[`item:${ITEM}`, "0"]]);
    assert.deepEqual(result, {
      ok: true,
      lines: [{ kind: "item", id: ITEM, plannedAmount: 0 }],
    });
  });

  it("reports every invalid amount by field name and keeps nothing", () => {
    const result = parseBudgetForm([
      [`item:${ITEM}`, "12,5"],
      [`source:${SOURCE}`, "-3"],
    ]);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(Object.keys(result.errors).sort(), [
        `item:${ITEM}`,
        `source:${SOURCE}`,
      ]);
    }
  });

  it("rejects zero written other than as a plain 0, and amounts over the integer limit", () => {
    for (const raw of ["00", "0.000", "2.147.483.648"]) {
      const result = parseBudgetForm([[`item:${ITEM}`, raw]]);
      assert.equal(result.ok, false, raw);
    }
    const limit = parseBudgetForm([[`item:${ITEM}`, "2.147.483.647"]]);
    assert.equal(limit.ok, true);
  });

  it("ignores fields that are not budget amounts", () => {
    const result = parseBudgetForm([
      ["month", "2026-10"],
      [`item:${ITEM}`, "100"],
    ]);
    assert.equal(result.ok, true);
  });

  it("rejects an id that is not a uuid", () => {
    const result = parseBudgetForm([["item:nope", "100"]]);
    assert.equal(result.ok, false);
  });

  it("rejects the same target sent twice", () => {
    const result = parseBudgetForm([
      [`item:${ITEM}`, "100"],
      [`item:${ITEM}`, "200"],
    ]);
    assert.equal(result.ok, false);
  });
});

describe("progressOf", () => {
  it("computes remaining and percent used", () => {
    assert.deepEqual(progressOf(100_000, 25_000), {
      planned: 100_000,
      actual: 25_000,
      remaining: 75_000,
      percent: 25,
      over: false,
    });
  });

  it("flags overspending", () => {
    const progress = progressOf(100_000, 130_000);
    assert.equal(progress.over, true);
    assert.equal(progress.remaining, -30_000);
    assert.equal(progress.percent, 130);
  });

  it("has no percent when nothing was planned", () => {
    const progress = progressOf(0, 5_000);
    assert.equal(progress.percent, null);
    assert.equal(progress.over, true);
  });

  it("is not over when nothing was planned or spent", () => {
    assert.equal(progressOf(0, 0).over, false);
  });
});

describe("buildProgressReport", () => {
  const items = [
    { id: "rent", name: "Rent", categoryId: "home", categoryName: "Home" },
    { id: "food", name: "Food", categoryId: "home", categoryName: "Home" },
    { id: "doctor", name: "Doctor", categoryId: "health", categoryName: "Health" },
    { id: "unused", name: "Unused", categoryId: "health", categoryName: "Health" },
  ];
  const sources = [
    { id: "salary", name: "Salary", kind: "fixed" as const },
    { id: "refunds", name: "Refunds", kind: "reimbursement" as const },
    { id: "idle", name: "Idle", kind: "fixed" as const },
  ];

  const report = buildProgressReport({
    items,
    sources,
    plannedByItem: { rent: 500_000, food: 100_000, doctor: 0 },
    spentByItem: { rent: 500_000, food: 130_000, extra: 1, doctor: 20_000 },
    plannedBySource: { salary: 1_500_000, refunds: 40_000 },
    receivedBySource: { salary: 1_500_000, refunds: 10_000 },
  });

  it("groups items by category, sorted by name, summing each category", () => {
    assert.deepEqual(
      report.categories.map((c) => c.name),
      ["Health", "Home"],
    );
    const home = report.categories.find((c) => c.name === "Home");
    assert.deepEqual(
      home?.items.map((i) => i.name),
      ["Food", "Rent"],
    );
    assert.deepEqual(home?.progress, progressOf(600_000, 630_000));
    assert.equal(home?.progress.over, true);
  });

  it("keeps an item that has a line of zero or only spending, and drops an untouched one", () => {
    const health = report.categories.find((c) => c.name === "Health");
    assert.deepEqual(
      health?.items.map((i) => i.name),
      ["Doctor"],
    );
    assert.equal(health?.items[0].unplanned, false); // a line of 0 is still planned
  });

  it("flags spending that has no line as unplanned", () => {
    const withUnplanned = buildProgressReport({
      items,
      sources,
      plannedByItem: {},
      spentByItem: { food: 7_000 },
      plannedBySource: {},
      receivedBySource: {},
    });
    const food = withUnplanned.categories[0].items[0];
    assert.equal(food.unplanned, true);
    assert.deepEqual(food.progress, progressOf(0, 7_000));
  });

  it("ignores spending on ids that are not known items", () => {
    const all = report.categories.flatMap((c) => c.items.map((i) => i.id));
    assert.equal(all.includes("extra"), false);
  });

  it("reports income per source and omits sources with nothing planned or received", () => {
    assert.deepEqual(
      report.sources.map((s) => s.name),
      ["Refunds", "Salary"],
    );
    assert.deepEqual(report.sources[0].progress, progressOf(40_000, 10_000));
  });

  it("totals expenses and incomes", () => {
    assert.deepEqual(report.expenseTotal, progressOf(600_000, 650_000));
    assert.deepEqual(report.incomeTotal, progressOf(1_540_000, 1_510_000));
  });

  it("splits the month into what is still available and what went over", () => {
    // Health is 20_000 over and Home 30_000 over, with nothing left in either.
    assert.deepEqual(report.expenseHeadroom, { available: 0, over: 50_000 });
  });

  it("sums the headroom per item, so a category's overspending hides nothing", () => {
    const split = buildProgressReport({
      items: [
        { id: "a", name: "A", categoryId: "c", categoryName: "C" },
        { id: "b", name: "B", categoryId: "c", categoryName: "C" },
      ],
      sources: [],
      plannedByItem: { a: 100_000, b: 100_000 },
      spentByItem: { a: 40_000, b: 150_000 },
      plannedBySource: {},
      receivedBySource: {},
    });
    // The category is 10_000 over overall, but item A still has 60_000 free.
    assert.deepEqual(split.expenseHeadroom, { available: 60_000, over: 50_000 });
  });

  it("keeps available minus over equal to the money left", () => {
    for (const figures of [report.expenseHeadroom]) {
      assert.equal(
        figures.available - figures.over,
        report.expenseTotal.remaining,
      );
    }
  });
});

describe("barWidth", () => {
  it("is the percent used, capped at 100", () => {
    assert.equal(barWidth(progressOf(100_000, 25_000)), 25);
    assert.equal(barWidth(progressOf(100_000, 100_000)), 100);
    assert.equal(barWidth(progressOf(100_000, 250_000)), 100);
  });

  it("is full when something was spent without a plan, and empty when nothing happened", () => {
    assert.equal(barWidth(progressOf(0, 5_000)), 100);
    assert.equal(barWidth(progressOf(0, 0)), 0);
  });

  it("is empty when nothing was spent against a plan", () => {
    assert.equal(barWidth(progressOf(100_000, 0)), 0);
  });
});

describe("plannedTotals", () => {
  it("sums spending and income separately, by field prefix", () => {
    assert.deepEqual(
      plannedTotals({
        "item:a": "100",
        "item:b": "250",
        "source:x": "1000",
      }),
      { spending: 350, income: 1000 },
    );
  });

  it("reads the Chilean thousands format the form accepts", () => {
    assert.deepEqual(plannedTotals({ "item:a": "1.500.000", "source:x": "2.961.617" }), {
      spending: 1_500_000,
      income: 2_961_617,
    });
  });

  it("counts blanks, zeros and invalid text as nothing", () => {
    assert.deepEqual(
      plannedTotals({ "item:a": "", "item:b": "0", "item:c": "abc", "source:x": "  " }),
      { spending: 0, income: 0 },
    );
  });

  it("is zero without fields, and ignores fields that are not item or source", () => {
    assert.deepEqual(plannedTotals({}), { spending: 0, income: 0 });
    assert.deepEqual(plannedTotals({ month: "500", "other:a": "9" }), {
      spending: 0,
      income: 0,
    });
  });
});

describe("headroomNet", () => {
  it("is what is left once the overspending takes its share of the slack", () => {
    assert.equal(headroomNet({ available: 60_000, over: 50_000 }), 10_000);
  });

  it("goes negative when the overspending is larger than the slack", () => {
    assert.equal(headroomNet({ available: 20_000, over: 50_000 }), -30_000);
  });

  it("is zero when neither side has money", () => {
    assert.equal(headroomNet({ available: 0, over: 0 }), 0);
  });

  it("matches the total's remaining for a report that is over the plan", () => {
    // The header card shows this net next to the total's `left`/`over by`, so
    // both must be the same number even when the overspending wins.
    const overPlan = buildProgressReport({
      items: [
        { id: "a", name: "A", categoryId: "c", categoryName: "C" },
        { id: "b", name: "B", categoryId: "c", categoryName: "C" },
      ],
      sources: [],
      plannedByItem: { a: 100_000, b: 100_000 },
      spentByItem: { a: 40_000, b: 220_000 },
      plannedBySource: {},
      receivedBySource: {},
    });
    assert.equal(headroomNet(overPlan.expenseHeadroom), -60_000);
    assert.equal(headroomNet(overPlan.expenseHeadroom), overPlan.expenseTotal.remaining);
  });
});

describe("showsHeadroomSplit", () => {
  it("shows the split only when both sides have money", () => {
    assert.equal(showsHeadroomSplit({ available: 60_000, over: 50_000 }), true);
    // The net total above already says these two on its own.
    assert.equal(showsHeadroomSplit({ available: 60_000, over: 0 }), false);
    assert.equal(showsHeadroomSplit({ available: 0, over: 50_000 }), false);
    assert.equal(showsHeadroomSplit({ available: 0, over: 0 }), false);
  });
});
