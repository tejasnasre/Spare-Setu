-- pgvector: available on Neon; locally via the pgvector/pgvector:pg17 image (docker-compose.dev.yml).
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "listing_embedding" (
	"inventory_item_id" text PRIMARY KEY NOT NULL,
	"content_hash" text NOT NULL,
	"gemini" vector(768),
	"mistral" vector(1024),
	"attempts" smallint DEFAULT 0 NOT NULL,
	"retry_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing_image_embedding" (
	"media_id" text PRIMARY KEY NOT NULL,
	"gemini" vector(768),
	"error" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"retry_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "listing_embedding" ADD CONSTRAINT "listing_embedding_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_image_embedding" ADD CONSTRAINT "listing_image_embedding_media_id_media_asset_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_asset"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listing_embedding_gemini_hnsw" ON "listing_embedding" USING hnsw ("gemini" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "listing_embedding_mistral_hnsw" ON "listing_embedding" USING hnsw ("mistral" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "listing_image_embedding_gemini_hnsw" ON "listing_image_embedding" USING hnsw ("gemini" vector_cosine_ops);