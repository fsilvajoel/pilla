CREATE TABLE "payments"."pix_receiver" (
	"id" uuid PRIMARY KEY NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"key_type" text NOT NULL,
	"key_value" text NOT NULL,
	"receiver_name" text NOT NULL,
	"city" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL,
	CONSTRAINT "pix_receiver_singleton_key" UNIQUE("singleton"),
	CONSTRAINT "pix_receiver_singleton_check" CHECK ("payments"."pix_receiver"."singleton"),
	CONSTRAINT "pix_receiver_key_type_check" CHECK ("payments"."pix_receiver"."key_type" IN ('CPF', 'CNPJ', 'EMAIL', 'PHONE', 'RANDOM'))
);
