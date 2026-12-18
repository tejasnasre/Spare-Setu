ALTER TABLE "part_request" ADD COLUMN "wave_count" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "part_request" ADD COLUMN "last_wave_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "request_recipient" ADD COLUMN "wave" smallint DEFAULT 1 NOT NULL;