CREATE TYPE "public"."payment_record_status" AS ENUM('created', 'paid', 'failed');--> statement-breakpoint
CREATE TABLE "payment" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"provider" text DEFAULT 'razorpay' NOT NULL,
	"provider_order_id" text NOT NULL,
	"provider_payment_id" text,
	"status" "payment_record_status" DEFAULT 'created' NOT NULL,
	"amount_paise" bigint NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"pay_token" text NOT NULL,
	"method" text,
	"failure_reason" text,
	"verified_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_providerOrderId_unique" UNIQUE("provider_order_id"),
	CONSTRAINT "payment_payToken_unique" UNIQUE("pay_token"),
	CONSTRAINT "payment_amount_positive" CHECK ("payment"."amount_paise" >= 100)
);
--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_order_id_created_at_index" ON "payment" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_status_index" ON "payment" USING btree ("status");