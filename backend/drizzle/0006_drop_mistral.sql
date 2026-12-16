DROP INDEX IF EXISTS "listing_embedding_mistral_hnsw";--> statement-breakpoint
ALTER TABLE "listing_embedding" DROP COLUMN IF EXISTS "mistral";
