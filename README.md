# finanzas-hogar

Shared household finance app for two people. Built with Next.js, Drizzle ORM and Postgres (Neon), deployed on Vercel.

- Stack decisions: [`docs/stack.md`](docs/stack.md)
- Data model: [`docs/data-model.md`](docs/data-model.md)
- Code layout: [`docs/architecture.md`](docs/architecture.md)

## Setup

Requirements: Node.js and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env
```

Set `DATABASE_URL` in `.env` to a Postgres database. On Neon, use the pooled connection string (the host contains `-pooler`).

## Authentication

Login uses [Better Auth](https://www.better-auth.com) with Google. Sign-up is closed: only the emails in `ALLOWED_EMAILS` can sign in, and everyone else is rejected. An empty list allows nobody.

1. In the Google Cloud console, create an OAuth client (type: Web application) and add this authorized redirect URI: `http://localhost:3000/api/auth/callback/google` (plus the production URL when you deploy).
2. Set these variables in `.env`:

| Variable | Purpose |
| --- | --- |
| `BETTER_AUTH_SECRET` | Signing secret. Generate one with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | App base URL, e.g. `http://localhost:3000`. |
| `GOOGLE_CLIENT_ID` | From the Google OAuth client. |
| `GOOGLE_CLIENT_SECRET` | From the Google OAuth client. |
| `ALLOWED_EMAILS` | Comma-separated emails allowed to sign in. |

The first allowed user to sign in creates the household; the second joins it. Better Auth uses the `users` table, and its extra tables are prefixed `auth_`.

## Database

The schema lives in `src/db/schema.ts`. Migrations are generated into `drizzle/` and committed.

```bash
pnpm db:generate   # generate a migration after changing the schema
pnpm db:migrate    # apply pending migrations to DATABASE_URL
pnpm db:seed       # insert sample accounts, income sources, categories and items
```

`db:seed` is idempotent: rows are matched by name and only the missing ones are inserted, so it is safe to run again. It uses the existing household (created on the first login) or creates one if there is none. The data lives in `src/db/seed-data.ts` and is only a sample; edit it to match your own categories and amounts before the first run, or change it in the app later.

`drizzle-kit` reads `DATABASE_URL` from `.env` automatically. The app itself talks to the database through the client exported from `src/db/index.ts`.

## Development

```bash
pnpm dev     # start the dev server on http://localhost:3000
pnpm lint
pnpm test    # unit tests (Node's built-in test runner)
pnpm build
```

Some tests need a real Postgres and are skipped unless `TEST_DATABASE_URL` is set. Point it at a throwaway database with the migrations applied (never your real one): the tests insert their own rows and delete them afterwards.

```bash
TEST_DATABASE_URL=postgres://user@localhost:5432/scratch pnpm test
```

### Screenshots

Take screenshots of the running app (a phone and a desktop size), for example to check a layout:

```bash
pnpm shots:login   # once: opens Chrome, sign in with Google, then close the window
pnpm shots         # saves the pages to .shots/ (start `pnpm dev` first)
pnpm shots /expenses /   # only some pages (in Git Bash use MSYS_NO_PATHCONV=1)
pnpm shots --menu        # also the phone view with the hamburger menu open
```

It uses your installed Chrome and a profile kept in `.auth/`. That folder holds a signed-in session, so it is gitignored: never commit or share it. Close Chrome before running `pnpm shots`, because the profile cannot be shared with an open window. Set `SHOTS_URL` to point at another address.

## Styling

The look (warm dark theme, rounded handwritten-style font, rounded cards, pill buttons, left sidebar) was approximated by eye from a screenshot of a previous project. All colors, radii and fonts are design tokens in `src/app/globals.css` (`@theme`), and components use semantic names such as `bg-surface`, `text-muted`, `text-income` and `rounded-card`, so the whole look is tuned from that one file. The fonts are loaded in `src/app/layout.tsx`. The theme is dark only. Signed-in pages live in the `(app)` route group and share the sidebar in `src/app/(app)/sidebar.tsx`; add an entry to `NAV_ITEMS` when a page ships.

If the dev server keeps showing old styles after you change the tokens, restart `pnpm dev`.

## Expenses

`/expenses` records spending and lists the expenses of a month (`?month=YYYY-MM`, current month by default). Each expense is recorded against an item and an account, counts toward a budget month (the month it was paid unless you pick another), and freezes the item's reimbursement percentage at that moment. Amounts are whole CLP; dots as thousands separators are accepted. Dates use the America/Santiago time zone. It needs items and accounts: run `pnpm db:seed` first.

## Incomes and reimbursements

`/incomes` records money received and lists the incomes of a month (`?month=YYYY-MM`, current month by default). Each income comes from an income source, lands in an account (the source's usual account is preselected), and counts toward a budget month (the month it was received unless you pick another). Amounts and dates follow the same rules as expenses. It needs income sources and accounts: run `pnpm db:seed` first.

A reimbursement income can be linked to the expense it covers, but only when its source is a reimbursement source and the expense has a reimbursement percentage. A linked income never changes the expense. The "Pending reimbursements" section lists every reimbursable expense, from any month, with what is still owed: the expected amount (`amount × percentage`) minus the sum of the incomes linked to it. Over-reimbursed expenses show nothing owed.

### Integration tests

The service tests for expenses and incomes run only when `TEST_DATABASE_URL` points at a throwaway Postgres (for example a Neon branch) with the migrations applied; otherwise they are skipped. They create their own households and delete them afterwards.

## Monthly budget

`/budget` plans a month and compares it with what actually happened (`?month=YYYY-MM`, current month by default).

1. **Create.** A month with no budget shows a "Create budget" button. The new budget is a **draft** copied from the most recent earlier month; income from a per-Friday source is recalculated as `rate × Fridays in the new month`. It starts empty when there is no earlier budget.
2. **Edit.** A draft lists every item and income source with an amount field. Leave a field blank for no line; `0` is a planned amount of zero. Saving replaces the draft's lines all at once, and nothing is saved if any amount is invalid.
3. **Confirm.** Confirming locks the budget: it cannot be edited or reopened (the server refuses further saves, not just the UI). Expenses and incomes can still be recorded in any month.

Under the budget, "Spending vs. budget" shows planned vs. spent per item and per category, and "Income vs. budget" shows planned vs. received per source, including reimbursement income. Spending or income with no line appears tagged "not planned". Amounts count toward the month they were assigned to, not the date they were paid. The spending total also splits into what is still available and what went over the plan, counted per item, so money left in one line is not hidden by an overspent line beside it. The pair appears only when both sides have an amount. It reads as a subtraction — available minus over — whose result is the money left, or, when the overspent lines outweigh the slack, the same amount shown as `over by`. The subtraction is spelled out because adding up only the `left` figures of the lines below lands on the available part, not on the net total.

## Editing and deleting expenses and incomes

Every expense in `/expenses` and every income in `/incomes` has **Edit** and **Delete** buttons. Both work in any month and whatever the state of that month's budget: a confirmed budget locks its planned lines, not the records of what actually happened.

- **Edit** opens the same form used to add, pre-filled. An expense keeps the reimbursement percentage it was created with, so changing the amount or the date never rewrites history; the percentage is copied again only if you pick a different item. An expense that already has reimbursements linked to it cannot be moved to an item without a reimbursement percentage: unlink those incomes first. An income follows the same rules as when it was created (a reimbursement source can be linked only to a reimbursable expense).
- **Delete** asks for confirmation first. Deleting an expense keeps the reimbursement incomes that were linked to it, as ordinary incomes. Deleting an income that covered an expense makes that expense pending again.

Pending reimbursements and the budget progress are computed from the records, so they update by themselves after an edit or a delete. There is no undo and no history of changes.

## Dashboard

The home page summarizes one month (`?month=YYYY-MM`, current month by default): income and spending against the budget, the net of the month (received minus spent), the state of the budget with a link to create or open it, and the total of reimbursements still pending (from any month). The spending card also splits the total into what is still available and what went over the plan, counted per item, so the money left in one line is not hidden by an overspent line beside it. The pair appears only when both sides have an amount, and it reads as the same subtraction as on the budget page, ending in the money left. It only reads data. The net is not an account balance: transfers between two accounts change no total, and balances are shown per savings account on `/savings` only. For a month without a budget it shows the real amounts and says there is no budget to compare with.

## Transfers and the savings debt

`/transfers` records money moved between two accounts of the household and lists the transfers of a month (`?month=YYYY-MM`, current month by default, by the date of the transfer). Each one has a kind and can be edited or deleted; deleting asks for confirmation and there is no undo.

- **Funding** (for example Salary → Utilities) and **Other** only move money between accounts. A transfer is **never an expense**, so it never counts against the budget; the bills themselves are expenses paid from the Utilities account.
- **Repayment to savings** must go into a savings account, because that is what it pays back. A repayment anywhere else is refused.

The **savings debt** is never stored. It is computed on every visit as everything spent from savings accounts minus the repayments made into a savings account, over all time: a funding or an other transfer into savings does not pay it. It is shown at the top of `/transfers` and of the dashboard whenever it is above zero. When more was repaid than spent it turns into a green **Savings credit** with the extra amount, and it is hidden only when savings are exactly even.

Account balances are not shown here; the savings balance is on `/savings`.

## Deploying to Vercel

The app deploys from the GitHub repository: every push to `main` creates a production deployment.

1. **Create the project.** In Vercel, import the repository. Keep the default build settings (`next build`).
2. **Set the environment variables** (Project Settings → Environment Variables, for Production):

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The Neon pooled connection string (the host contains `-pooler`). Using the same database as local development means both see the same data. |
| `BETTER_AUTH_SECRET` | A new secret for production: `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | The production URL, e.g. `https://your-app.vercel.app`. It is only known after the first deployment, so set it and redeploy. |
| `GOOGLE_CLIENT_ID` | From the Google OAuth client. |
| `GOOGLE_CLIENT_SECRET` | From the Google OAuth client. |
| `ALLOWED_EMAILS` | Comma-separated emails allowed to sign in. If it is empty nobody can sign in. |

3. **Deploy once** to get the production URL.
4. **Point the login at that URL.** Set `BETTER_AUTH_URL` to it, and in the Google Cloud console add `https://your-app.vercel.app/api/auth/callback/google` to the OAuth client's authorized redirect URIs. If the OAuth consent screen is in testing mode, both emails must be listed as test users.
5. **Redeploy** (a new deployment is needed for the changed variable to apply), then sign in.

The database migrations are not run by the deployment. Apply them with `pnpm db:migrate` against the database before deploying a change that adds a migration.

### The pnpm version

`package.json` pins `pnpm@12.15.0`, which Vercel does not officially support yet (see vercel/vercel issues 17434 and 17560). Do not set `ENABLE_EXPERIMENTAL_COREPACK`: it would force pnpm 12 and is known to fail.

The first deployment failed at the install step with `ERR_PNPM_IGNORED_BUILDS`: a recent pnpm refuses to finish while a dependency with an install script has no explicit decision, and CI treats that as an error (locally it only warns, because the packages are installed anyway). `pnpm-workspace.yaml` now says `esbuild: false`, meaning its install script is reviewed and not run. esbuild works without it and is only used by `drizzle-kit`, a development tool. If a new dependency with an install script is added, the same error comes back until it is listed under `allowBuilds`; reproduce it with `CI=true pnpm install --frozen-lockfile`.

## Categories and items

`/categories` is where the household shapes its own budget: the categories and the items inside them. The sample data from `pnpm db:seed` is only a starting point; every part of it can be changed or removed from this page.

- **Categories** can be added, renamed and deleted. **Items** can be added, renamed, moved to another category and given a reimbursement percentage (blank means not reimbursable).
- Names are trimmed, at most 60 characters. A category name is unique in the household and an item name is unique inside its category, ignoring upper and lower case and repeated spaces.
- **An item that has expenses or budget lines cannot be deleted**, and neither can a category that still has items. The page says what blocks it. To get rid of an item that was used, rename it, or edit those expenses to use another item and delete it once nothing points to it.
- Changing an item's percentage affects only expenses recorded afterwards: each expense keeps the percentage it was created with. Moving an item to another category regroups its past months under the new category in the totals, because a category total is the sum of its items.
- There is no archive and no undo.

## Savings

`/savings` is split in two tabs. **Movements** shows how much the household has saved and how it moved; **Goals** (`/savings/goals`) is what it is saving toward. Both live under the same `Savings` entry in the menu, so the menu did not grow.

Movements lists every savings account with its balance today, the total on top, and the movements of one calendar month (`?month=YYYY-MM`, current month by default) with the balance at the start and at the end of that month. It needs a starting point: for each savings account, use **Set opening balance** to type how much was saved at the start of a given day (zero is allowed; the day cannot be in the future). Until then the account shows no balance.

- **The balance is never stored.** It is computed on every visit: the opening amount, plus incomes received into the account, plus transfers into it, minus transfers out of it, minus expenses paid from it, up to today. Only the opening amount and its date are stored, in two optional columns of `accounts`.
- **Movements from the opening day on count.** The amount is what there was at the start of that day, so a movement made on that day is added to it and one dated earlier is ignored. Use the figure from before you registered that day's movements, or they would be counted twice. Movements dated after today are not counted yet.
- **Several savings accounts** each have their own balance and the page shows their sum. A transfer between two of them changes neither total.
- **The savings debt is a different number.** It still lives on `/transfers` and the dashboard and counts only what was spent from savings minus the repayments. Changing the opening balance never changes it.
- Changing the opening balance later moves every balance by the difference. There is no history of past values.

Account balances for Salary and Utilities are not part of these pages.

### Savings goals

The **Goals** tab (`/savings/goals`) tracks what the household is saving toward. Each goal has a name, a target amount and an optional target date; when the date is set and still ahead, the card also says what to put aside per month to get there, counting the target month.

- **A contribution is a real transfer.** Contributing opens the transfer form with the goal already chosen and the destination limited to savings accounts, so the money really moved and counts in the savings balance once. The source is any account, because money is usually put aside from Salary, and the kind starts on Funding.
- **Progress is never stored.** It is the sum of the transfers linked to the goal, computed on every visit, so editing or deleting a contribution changes it at once. A goal is **achieved** when the contributions reach its target, and the card says by how much they went past it.
- **Archive instead of deleting.** An archived goal keeps its contributions and its history, stops counting as active and no longer accepts contributions. Creating, editing or archiving a goal changes no balance and no debt by itself: only the transfers do.
- **A goal can also be picked on `/transfers`**, where the form has an optional goal field. A contribution that lands outside a savings account is refused, and editing a transfer whose goal was archived keeps that goal rather than dropping it silently.

## Continuous integration

Every pull request to `main`, and every push to it, runs the workflow in `.github/workflows/ci.yml` on GitHub Actions. It has three jobs, and `main` does not accept a merge until all three pass:

- **`Quality`**: `pnpm lint`, the route types (`pnpm exec next typegen`), `pnpm exec tsc --noEmit` and the unit tests (`pnpm test` without a database).
- **`Build`**: `pnpm build` with fake environment variables. They are plain values in the workflow, not secrets: the build never connects to the database.
- **`Tests (Postgres)`**: a Postgres 17 that only lives during the run, the migrations applied to it from an empty database, and the full suite, integration tests included. A last step fails when the integration suites were skipped, because a skipped suite does not fail a run. It never touches the real database or a Neon branch.

To run the same checks before pushing:

```
pnpm lint
pnpm exec next typegen && pnpm exec tsc --noEmit
pnpm test
pnpm build
TEST_DATABASE_URL=<a throwaway database with the migrations> pnpm test
```

`pnpm exec tsc --noEmit` only passes on a fresh checkout after `next typegen`: `LayoutProps` and the other route types are generated files, which `.next` already has on a machine that built before.

### The protection rule of `main`

It is a repository setting, not a file, so it is not in the diff of any pull request:

- A pull request is required, with no approvals (a personal repository cannot approve its own), and the checks `Quality`, `Build` and `Tests (Postgres)` have to pass. The branch does not need to be up to date.
- It applies to the admin too: there is no bypass. If GitHub Actions itself is down and a merge cannot wait, turn the rule off in Settings → Branches and turn it back on afterwards.
- Force pushes to `main` and deleting it are refused.
- The Vercel check is not required: it is a deploy preview, not a test.
- **Renaming a job in `ci.yml` means updating the rule**, because it waits for those exact names; otherwise every merge stays blocked waiting for a check that no longer exists.
