import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  debtStanding,
  monthlyNet,
  transferKindLabel,
  validateTransferInput,
} from "./rules.ts";

const SALARY = "11111111-1111-4111-8111-111111111111";
const SAVINGS = "22222222-2222-4222-8222-222222222222";

const valid = {
  fromAccountId: SALARY,
  toAccountId: SAVINGS,
  amount: "150.000",
  madeOn: "2026-10-23",
  budgetMonth: "2026-10",
  kind: "repayment",
  goalId: "",
};

describe("validateTransferInput", () => {
  it("normalizes a valid transfer", () => {
    assert.deepEqual(validateTransferInput(valid), {
      ok: true,
      value: {
        fromAccountId: SALARY,
        toAccountId: SAVINGS,
        amount: 150000,
        madeOn: "2026-10-23",
        budgetMonth: "2026-10-01",
        kind: "repayment",
        goalId: null,
      },
    });
  });

  it("turns the chosen month into the first day of that month", () => {
    const result = validateTransferInput({ ...valid, budgetMonth: " 2026-12 " });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value.budgetMonth, "2026-12-01");
  });

  it("refuses a month that is not a month", () => {
    const result = validateTransferInput({ ...valid, budgetMonth: "2026-13" });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(Object.keys(result.errors), ["budgetMonth"]);
    }
  });

  it("keeps the date and the month it counts toward apart", () => {
    // Paid on 31 October, booked to November.
    const result = validateTransferInput({
      ...valid,
      madeOn: "2026-10-31",
      budgetMonth: "2026-11",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.madeOn, "2026-10-31");
      assert.equal(result.value.budgetMonth, "2026-11-01");
    }
  });

  it("keeps a goal id when one is sent", () => {
    const GOAL = "33333333-3333-4333-8333-333333333333";
    const result = validateTransferInput({ ...valid, goalId: ` ${GOAL} ` });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value.goalId, GOAL);
  });

  it("turns a missing goal into null", () => {
    const result = validateTransferInput({ ...valid, goalId: "   " });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.value.goalId, null);
  });

  it("refuses a goal id that is not a UUID", () => {
    const result = validateTransferInput({ ...valid, goalId: "not-a-goal" });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(Object.keys(result.errors), ["goalId"]);
    }
  });

  it("accepts each kind", () => {
    for (const kind of ["repayment", "funding", "other"]) {
      const result = validateTransferInput({ ...valid, kind });
      assert.equal(result.ok, true, kind);
    }
  });

  it("trims what the form sends", () => {
    const result = validateTransferInput({
      ...valid,
      amount: " 900 ",
      madeOn: " 2026-10-23 ",
      kind: " funding ",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.amount, 900);
      assert.equal(result.value.kind, "funding");
    }
  });

  it("refuses moving money from an account to itself", () => {
    const result = validateTransferInput({ ...valid, toAccountId: SALARY });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(Object.keys(result.errors), ["toAccountId"]);
    }
  });

  it("reports every invalid field", () => {
    const result = validateTransferInput({
      fromAccountId: "x",
      toAccountId: "",
      amount: "12,5",
      madeOn: "2026-02-30",
      budgetMonth: "",
      kind: "gift",
      goalId: "zzz",
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.deepEqual(Object.keys(result.errors).sort(), [
        "amount",
        "budgetMonth",
        "fromAccountId",
        "goalId",
        "kind",
        "madeOn",
        "toAccountId",
      ]);
    }
  });

  it("rejects zero and negative amounts", () => {
    for (const amount of ["0", "-5", ""]) {
      const result = validateTransferInput({ ...valid, amount });
      assert.equal(result.ok, false, amount);
    }
  });

  it("rejects a date outside the supported years", () => {
    const result = validateTransferInput({ ...valid, madeOn: "0000-01-01" });
    assert.equal(result.ok, false);
  });
});

describe("transferKindLabel", () => {
  it("describes each kind in words", () => {
    assert.equal(transferKindLabel("repayment"), "Repayment to savings");
    assert.equal(transferKindLabel("funding"), "Funding");
    assert.equal(transferKindLabel("other"), "Other");
  });
});

describe("debtStanding", () => {
  it("is a debt while more was spent from savings than repaid", () => {
    assert.deepEqual(debtStanding(567804), { kind: "debt", amount: 567804 });
    assert.deepEqual(debtStanding(1), { kind: "debt", amount: 1 });
  });

  it("is a credit, as a positive amount, when more was repaid than spent", () => {
    assert.deepEqual(debtStanding(-50000), { kind: "credit", amount: 50000 });
    assert.deepEqual(debtStanding(-1), { kind: "credit", amount: 1 });
  });

  it("is nothing when savings are exactly even", () => {
    assert.deepEqual(debtStanding(0), { kind: "even" });
  });
});

describe("monthlyNet", () => {
  const none = { spentFromSavings: 0, movedOutOfSavings: 0, movedIntoSavings: 0 };

  it("is income minus spending when savings did nothing", () => {
    assert.equal(monthlyNet(1_000, 400, none), 600);
    assert.equal(monthlyNet(100, 400, none), -300);
  });

  it("does not count what was spent from savings", () => {
    assert.equal(monthlyNet(1_000, 400, { ...none, spentFromSavings: 150 }), 750);
  });

  it("adds money moved out of savings", () => {
    assert.equal(monthlyNet(1_000, 400, { ...none, movedOutOfSavings: 105 }), 705);
  });

  it("subtracts money moved into savings", () => {
    assert.equal(monthlyNet(1_000, 400, { ...none, movedIntoSavings: 400 }), 200);
  });

  it("combines everything at once", () => {
    // Savings -> Salary 30k + 30k + 45.203 moved out, Salary -> Savings 400k moved in.
    assert.equal(
      monthlyNet(3_000_000, 2_000_000, {
        spentFromSavings: 50_000,
        movedOutOfSavings: 105_203,
        movedIntoSavings: 400_000,
      }),
      755_203,
    );
  });
});
