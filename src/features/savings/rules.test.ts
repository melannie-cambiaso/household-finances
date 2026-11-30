import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { firstOfMonth } from "../../shared/dates.ts";

import {
  currentBalance,
  monthStatement,
  validateOpeningBalance,
  type Movement,
} from "./rules.ts";

const TODAY = "2026-10-24";

describe("validateOpeningBalance", () => {
  it("normalizes a valid opening balance", () => {
    assert.deepEqual(
      validateOpeningBalance({ amount: "1.250.000", on: "2026-09-30" }, TODAY),
      { ok: true, value: { amount: 1250000, on: "2026-09-30" } },
    );
  });

  it("accepts zero, which is a real starting point", () => {
    assert.deepEqual(
      validateOpeningBalance({ amount: "0", on: "2026-09-30" }, TODAY),
      { ok: true, value: { amount: 0, on: "2026-09-30" } },
    );
  });

  it("trims what the form sends and accepts today", () => {
    const result = validateOpeningBalance(
      { amount: " 500 ", on: ` ${TODAY} ` },
      TODAY,
    );
    assert.deepEqual(result, {
      ok: true,
      value: { amount: 500, on: TODAY },
    });
  });

  it("rejects an amount that is empty, negative, decimal or text", () => {
    for (const amount of ["", "-5", "1,5", "12.5", "abc", "1.00"]) {
      const result = validateOpeningBalance({ amount, on: "2026-09-30" }, TODAY);
      assert.equal(result.ok, false, amount);
      if (!result.ok) {
        assert.equal(
          result.errors.amount,
          "Enter a whole amount of zero or more",
          amount,
        );
      }
    }
  });

  it("rejects an invalid or future date", () => {
    for (const on of ["", "2026-02-30", "30-09-2026"]) {
      const result = validateOpeningBalance({ amount: "10", on }, TODAY);
      assert.equal(result.ok, false, on);
      if (!result.ok) assert.equal(result.errors.on, "Enter a valid date", on);
    }
    const future = validateOpeningBalance({ amount: "10", on: "2026-10-25" }, TODAY);
    assert.equal(future.ok, false);
    if (!future.ok) {
      assert.equal(future.errors.on, "The date cannot be in the future");
    }
  });

  it("reports both errors at once", () => {
    const result = validateOpeningBalance({ amount: "x", on: "nope" }, TODAY);
    assert.deepEqual(result, {
      ok: false,
      errors: {
        amount: "Enter a whole amount of zero or more",
        on: "Enter a valid date",
      },
    });
  });
});

function movement(
  date: string,
  amount: number,
  label = "x",
  kind: Movement["kind"] = "expense",
  month = firstOfMonth(date),
): Movement {
  return { date, amount, label, kind, month };
}

describe("monthStatement", () => {
  const opening = { amount: 1000, on: "2026-09-30" };

  it("counts a movement in the month it belongs to, not the month of its date", () => {
    // Paid on 31 October, booked to November: it shows in November and moves
    // that month's balance, while keeping its real date.
    const late = movement("2026-10-31", 500, "late", "transfer_in", "2026-11-01");

    const october = monthStatement(opening, [late], "2026-10-01");
    assert.deepEqual(october.rows, []);
    assert.equal(october.endBalance, 1000);

    const november = monthStatement(opening, [late], "2026-11-01");
    assert.equal(november.rows.length, 1);
    assert.equal(november.rows[0].date, "2026-10-31");
    assert.equal(november.endBalance, 1500);
  });

  it("keeps the balance adding up when a booked month interleaves with later days", () => {
    // A transfer dated the 20th but booked to July, and an expense paid on the
    // 25th that stays in June. Each month must still add up on its own.
    const late = movement("2026-06-20", 500, "late", "transfer_in", "2026-07-01");
    const spent = movement("2026-06-25", -300, "spent");
    const juneOpening = { amount: 1000, on: "2026-06-01" };

    const june = monthStatement(juneOpening, [late, spent], "2026-06-01");
    assert.deepEqual(june.rows.map((r) => r.label), ["spent"]);
    assert.equal(june.endBalance, 700);

    const july = monthStatement(juneOpening, [late, spent], "2026-07-01");
    assert.deepEqual(july.rows.map((r) => r.label), ["late"]);
    assert.equal(july.startBalance, june.endBalance);
    assert.equal(july.endBalance, 1200);
    assert.equal(
      july.startBalance! + july.rows.reduce((total, r) => total + r.amount, 0),
      july.endBalance,
    );
  });

  it("starts from the opening amount and applies the month's movements", () => {
    const result = monthStatement(
      opening,
      [movement("2026-10-02", -300), movement("2026-10-10", 500)],
      "2026-10-01",
    );
    assert.equal(result.startBalance, 1000);
    assert.equal(result.endBalance, 1200);
    assert.equal(result.rows.length, 2);
  });

  it("lists rows newest first, each with the balance right after it", () => {
    const result = monthStatement(
      opening,
      [
        movement("2026-10-10", 500, "income"),
        movement("2026-10-02", -300, "spend"),
      ],
      "2026-10-01",
    );
    assert.deepEqual(
      result.rows.map((r) => [r.label, r.balance]),
      [
        ["income", 1200],
        ["spend", 700],
      ],
    );
  });

  it("keeps the order it was given for movements on the same day", () => {
    const result = monthStatement(
      opening,
      [movement("2026-10-05", -100, "first"), movement("2026-10-05", -50, "second")],
      "2026-10-01",
    );
    assert.deepEqual(
      result.rows.map((r) => [r.label, r.balance]),
      [
        ["second", 850],
        ["first", 900],
      ],
    );
  });

  it("carries earlier months into the starting balance", () => {
    const result = monthStatement(
      opening,
      [movement("2026-10-15", -200), movement("2026-11-03", 100)],
      "2026-11-01",
    );
    assert.equal(result.startBalance, 800);
    assert.equal(result.endBalance, 900);
    assert.equal(result.rows.length, 1);
  });

  it("ignores movements before the opening date", () => {
    const result = monthStatement(
      opening,
      [movement("2026-09-29", -999), movement("2026-09-01", -999)],
      "2026-10-01",
    );
    assert.equal(result.startBalance, 1000);
    assert.equal(result.endBalance, 1000);
    assert.deepEqual(result.rows, []);
  });

  it("counts the movements made on the opening date", () => {
    const result = monthStatement(
      opening,
      [movement("2026-09-30", -300)],
      "2026-10-01",
    );
    assert.equal(result.startBalance, 700);
    assert.equal(result.endBalance, 700);
  });

  it("has no starting balance when the opening falls inside the month", () => {
    const result = monthStatement(
      { amount: 1000, on: "2026-10-10" },
      [movement("2026-10-09", -999), movement("2026-10-12", -100)],
      "2026-10-01",
    );
    assert.equal(result.startBalance, null);
    assert.equal(result.endBalance, 900);
    assert.equal(result.rows.length, 1);
  });

  it("starts at the opening amount when the opening is the first day of the month", () => {
    const result = monthStatement(
      { amount: 1000, on: "2026-10-01" },
      [movement("2026-10-01", -999), movement("2026-10-02", -100)],
      "2026-10-01",
    );
    assert.equal(result.startBalance, 1000);
    assert.equal(result.endBalance, -99);
    assert.equal(result.rows.length, 2);
  });

  it("has no balance for a month entirely before the opening", () => {
    const result = monthStatement(
      opening,
      [movement("2026-08-10", -100)],
      "2026-08-01",
    );
    assert.equal(result.startBalance, null);
    assert.equal(result.endBalance, null);
    assert.deepEqual(result.rows, []);
  });

  it("can go negative and keeps the sign of each row", () => {
    const result = monthStatement(
      { amount: 100, on: "2026-09-30" },
      [movement("2026-10-02", -300)],
      "2026-10-01",
    );
    assert.equal(result.endBalance, -200);
    assert.equal(result.rows[0].amount, -300);
  });
});

describe("currentBalance", () => {
  const opening = { amount: 1000, on: "2026-09-30" };

  it("is the opening amount plus every movement up to the given date", () => {
    const movements = [
      movement("2026-10-02", -300),
      movement("2026-10-10", 500),
      movement("2026-10-20", -50),
    ];
    assert.equal(currentBalance(opening, movements, "2026-10-24"), 1150);
  });

  it("counts a movement made on the given date but not a later one", () => {
    const movements = [movement("2026-10-10", 500), movement("2026-10-11", -50)];
    assert.equal(currentBalance(opening, movements, "2026-10-10"), 1500);
  });

  it("ignores movements before the opening date", () => {
    const movements = [movement("2026-09-29", -999), movement("2026-09-01", -999)];
    assert.equal(currentBalance(opening, movements, "2026-10-24"), 1000);
  });

  it("has no balance before the opening date", () => {
    assert.equal(currentBalance(opening, [], "2026-09-29"), null);
  });

  it("is the opening amount on the opening date when nothing moved that day", () => {
    assert.equal(currentBalance(opening, [], "2026-09-30"), 1000);
  });

  it("counts the movements made on the opening date", () => {
    assert.equal(currentBalance(opening, [movement("2026-09-30", -5)], "2026-09-30"), 995);
    assert.equal(currentBalance(opening, [movement("2026-09-30", -5)], "2026-10-24"), 995);
  });
});
