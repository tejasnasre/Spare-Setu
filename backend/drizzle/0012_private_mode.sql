ALTER TABLE "business_profile" ADD COLUMN "private_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "seller_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "part_request" ADD COLUMN "buyer_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quote" ADD COLUMN "seller_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "thread" ADD COLUMN "seller_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Factories start private: showing one that wanted to stay hidden can't be undone, hiding one that didn't is a single switch in Account.
UPDATE "business_profile" SET "private_mode" = true WHERE "business_type" = 'manufacturer';
--> statement-breakpoint
-- Deals already under way go unnamed too, so nothing open is left half hidden. Placed orders keep their names.
UPDATE "part_request" SET "buyer_hidden" = true WHERE "status" IN ('open', 'quoted') AND "organization_id" IN (SELECT "organization_id" FROM "business_profile" WHERE "private_mode");--> statement-breakpoint
UPDATE "quote" SET "seller_hidden" = true WHERE "status" = 'submitted' AND "organization_id" IN (SELECT "organization_id" FROM "business_profile" WHERE "private_mode");--> statement-breakpoint
UPDATE "thread" SET "seller_hidden" = true WHERE "order_id" IS NULL AND "seller_organization_id" IN (SELECT "organization_id" FROM "business_profile" WHERE "private_mode");
