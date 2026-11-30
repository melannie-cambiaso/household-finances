ALTER TABLE "transfers" ADD COLUMN "budget_month" date;
--> statement-breakpoint
UPDATE "transfers" SET "budget_month" = date_trunc('month', "made_on")::date;
--> statement-breakpoint
ALTER TABLE "transfers" ALTER COLUMN "budget_month" SET NOT NULL;
