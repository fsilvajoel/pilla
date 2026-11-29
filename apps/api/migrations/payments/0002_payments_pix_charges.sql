CREATE TABLE "payments"."pix_charges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"loan_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"option" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"txid" text NOT NULL,
	"charge_date" date NOT NULL,
	"br_code" text NOT NULL,
	"payment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pix_charges_txid_key" UNIQUE("txid"),
	CONSTRAINT "pix_charges_payment_id_key" UNIQUE("payment_id"),
	CONSTRAINT "pix_charges_amount_cents_check" CHECK ("payments"."pix_charges"."amount_cents" > 0),
	CONSTRAINT "pix_charges_option_check" CHECK ("payments"."pix_charges"."option" IN ('NEXT_INSTALLMENT', 'OVERDUE_TOTAL'))
);
--> statement-breakpoint
ALTER TABLE "payments"."payments" DROP CONSTRAINT "payments_channel_check";--> statement-breakpoint
ALTER TABLE "payments"."payments" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments"."pix_charges" ADD CONSTRAINT "pix_charges_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "payments"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pix_charges_day_key" ON "payments"."pix_charges" USING btree ("loan_id","option","amount_cents","charge_date","account_id") WHERE "payments"."pix_charges"."payment_id" IS NULL;--> statement-breakpoint
CREATE INDEX "pix_charges_person_id_charge_date_idx" ON "payments"."pix_charges" USING btree ("person_id","charge_date");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_portal_pending_review_loan_key" ON "payments"."payments" USING btree ("loan_id") WHERE "payments"."payments"."status" = 'PENDING_REVIEW' AND "payments"."payments"."channel" = 'PORTAL';--> statement-breakpoint
ALTER TABLE "payments"."payments" ADD CONSTRAINT "payments_created_by_channel_check" CHECK (("payments"."payments"."created_by" IS NULL) = ("payments"."payments"."channel" = 'PORTAL'));--> statement-breakpoint
ALTER TABLE "payments"."payments" ADD CONSTRAINT "payments_channel_check" CHECK ("payments"."payments"."channel" IN ('ADMIN', 'PORTAL'));