DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "lending"."loans" WHERE "type" = 'INTEREST_ONLY') THEN
    RAISE EXCEPTION 'RFC-006: já existem contratos INTEREST_ONLY sem fixed_installment_cents/interest_base; migre-os antes';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "lending"."installments" ALTER COLUMN "created_at" SET DEFAULT clock_timestamp();--> statement-breakpoint
ALTER TABLE "lending"."loans" ADD COLUMN "fixed_installment_cents" bigint;--> statement-breakpoint
ALTER TABLE "lending"."loans" ADD COLUMN "interest_base" text;--> statement-breakpoint
ALTER TABLE "lending"."loans" ADD CONSTRAINT "loans_open_ended_check" CHECK (("lending"."loans"."type" = 'INTEREST_ONLY' AND "lending"."loans"."fixed_installment_cents" IS NOT NULL AND "lending"."loans"."fixed_installment_cents" > 0 AND "lending"."loans"."interest_base" IN ('CURRENT_BALANCE', 'BASE_DEBT')) OR ("lending"."loans"."type" <> 'INTEREST_ONLY' AND "lending"."loans"."fixed_installment_cents" IS NULL AND "lending"."loans"."interest_base" IS NULL));