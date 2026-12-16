CREATE TABLE "push_receipt" (
	"ticket_id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "push_receipt_created_at_index" ON "push_receipt" USING btree ("created_at");