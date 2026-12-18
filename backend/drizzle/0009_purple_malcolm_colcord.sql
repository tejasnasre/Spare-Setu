ALTER TABLE "order" ADD COLUMN "substitute_approval" jsonb;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "substitute_approved_by_user_id" text;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "substitute_approved_by_name" text;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "substitute_approver_role" text;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "substitute_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "substitute_approval_note" text;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_substitute_approved_by_user_id_user_id_fk" FOREIGN KEY ("substitute_approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;