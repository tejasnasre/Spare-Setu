CREATE TYPE "public"."alias_kind" AS ENUM('local_name', 'cross_reference', 'superseded_by', 'oem_number');--> statement-breakpoint
CREATE TYPE "public"."business_constitution" AS ENUM('proprietorship', 'partnership', 'llp', 'private_limited', 'public_limited', 'huf', 'cooperative', 'other');--> statement-breakpoint
CREATE TYPE "public"."business_type" AS ENUM('manufacturer', 'dealer', 'distributor', 'repair_shop', 'oem_service_center');--> statement-breakpoint
CREATE TYPE "public"."delivery_preference" AS ENUM('pickup', 'delivery', 'either');--> statement-breakpoint
CREATE TYPE "public"."dispute_reason" AS ENUM('wrong_part', 'damaged', 'not_delivered', 'counterfeit', 'quantity_mismatch', 'price_mismatch', 'other');--> statement-breakpoint
CREATE TYPE "public"."dispute_status" AS ENUM('open', 'under_review', 'resolved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('pending', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('gst_certificate', 'udyam_certificate', 'pan_card', 'shop_establishment', 'factory_license', 'cancelled_cheque', 'other');--> statement-breakpoint
CREATE TYPE "public"."fulfilment_mode" AS ENUM('pickup', 'seller_delivery', 'third_party_courier');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('pending', 'processing', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."inventory_source" AS ENUM('manual', 'csv_import', 'photo', 'voice');--> statement-breakpoint
CREATE TYPE "public"."inventory_status" AS ENUM('active', 'paused', 'out_of_stock', 'archived');--> statement-breakpoint
CREATE TYPE "public"."legal_document" AS ENUM('terms_of_service', 'privacy_policy', 'seller_agreement');--> statement-breakpoint
CREATE TYPE "public"."match_reason" AS ENUM('stock_match', 'catalog_match', 'category_dealer', 'nearby_supplier');--> statement-breakpoint
CREATE TYPE "public"."media_purpose" AS ENUM('part_image', 'request_image', 'verification_doc', 'business_logo', 'avatar', 'invoice', 'import_file', 'message_attachment', 'dispute_evidence');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('placed', 'confirmed', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'completed', 'cancelled', 'disputed');--> statement-breakpoint
CREATE TYPE "public"."part_condition" AS ENUM('new', 'new_old_stock', 'refurbished', 'used_working', 'for_repair');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('unpaid', 'partially_paid', 'paid');--> statement-breakpoint
CREATE TYPE "public"."payment_terms" AS ENUM('advance', 'cash_on_delivery', 'upi_on_delivery', 'credit_7', 'credit_15', 'credit_30');--> statement-breakpoint
CREATE TYPE "public"."quote_status" AS ENUM('submitted', 'accepted', 'rejected', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('open', 'actioned', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('open', 'quoted', 'ordered', 'fulfilled', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."request_urgency" AS ENUM('line_down', 'urgent', 'planned');--> statement-breakpoint
CREATE TYPE "public"."stock_unit" AS ENUM('piece', 'set', 'pair', 'metre', 'kg', 'litre', 'box', 'roll');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('unverified', 'pending', 'verified', 'rejected', 'suspended');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"inviter_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo" text,
	"created_at" timestamp NOT NULL,
	"metadata" text,
	CONSTRAINT "organization_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	"active_organization_id" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"role" text,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp,
	"phone" text,
	"locale" text DEFAULT 'en',
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_user_id" text,
	"organization_id" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"ip_address" text,
	"user_agent" text,
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brand" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"country" text,
	"website" text,
	"is_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "business_brand" (
	"organization_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"is_authorised_dealer" boolean DEFAULT false NOT NULL,
	"authorisation_verified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "business_brand_organization_id_brand_id_pk" PRIMARY KEY("organization_id","brand_id")
);
--> statement-breakpoint
CREATE TABLE "business_category" (
	"organization_id" text NOT NULL,
	"category_id" text NOT NULL,
	CONSTRAINT "business_category_organization_id_category_id_pk" PRIMARY KEY("organization_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "business_profile" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"business_type" "business_type" NOT NULL,
	"legal_name" text NOT NULL,
	"trade_name" text,
	"constitution" "business_constitution" NOT NULL,
	"gstin" text,
	"pan" text,
	"udyam_number" text,
	"address_line1" text NOT NULL,
	"address_line2" text,
	"landmark" text,
	"city" text NOT NULL,
	"district" text NOT NULL,
	"state" text NOT NULL,
	"state_code" text NOT NULL,
	"pincode" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"industrial_area_id" text,
	"contact_phone" text NOT NULL,
	"contact_email" text NOT NULL,
	"website" text,
	"description" text,
	"operating_hours" jsonb,
	"offers_pickup" boolean DEFAULT true NOT NULL,
	"offers_delivery" boolean DEFAULT false NOT NULL,
	"delivery_radius_km" real DEFAULT 15 NOT NULL,
	"accepts_requests" boolean DEFAULT true NOT NULL,
	"default_payment_terms" "payment_terms" DEFAULT 'cash_on_delivery' NOT NULL,
	"verification_status" "verification_status" DEFAULT 'unverified' NOT NULL,
	"verification_submitted_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"verified_by_user_id" text,
	"verification_note" text,
	"rating_avg" numeric(3, 2) DEFAULT '0' NOT NULL,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"orders_completed" integer DEFAULT 0 NOT NULL,
	"orders_cancelled_by_self" integer DEFAULT 0 NOT NULL,
	"median_response_minutes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_profile_gstin_unique" UNIQUE("gstin"),
	CONSTRAINT "business_profile_udyamNumber_unique" UNIQUE("udyam_number"),
	CONSTRAINT "pincode_format" CHECK ("business_profile"."pincode" ~ '^[1-9][0-9]{5}$'),
	CONSTRAINT "lat_range" CHECK ("business_profile"."lat" between -90 and 90),
	CONSTRAINT "lng_range" CHECK ("business_profile"."lng" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "dispute" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"raised_by_organization_id" text NOT NULL,
	"raised_by_user_id" text NOT NULL,
	"reason" "dispute_reason" NOT NULL,
	"description" text NOT NULL,
	"evidence_media_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "dispute_status" DEFAULT 'open' NOT NULL,
	"resolution" text,
	"resolved_by_user_id" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_job" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"filename" text NOT NULL,
	"status" "import_status" DEFAULT 'pending' NOT NULL,
	"total_rows" integer DEFAULT 0 NOT NULL,
	"created_rows" integer DEFAULT 0 NOT NULL,
	"updated_rows" integer DEFAULT 0 NOT NULL,
	"failed_rows" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "industrial_area" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"authority" text NOT NULL,
	"city" text NOT NULL,
	"district" text NOT NULL,
	"state" text NOT NULL,
	"state_code" text NOT NULL,
	"center_lat" double precision NOT NULL,
	"center_lng" double precision NOT NULL,
	"radius_km" real DEFAULT 10 NOT NULL,
	"is_live" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "industrial_area_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "inventory_item" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"part_id" text,
	"title" text NOT NULL,
	"raw_part_number" text,
	"normalized_part_number" text,
	"brand_id" text,
	"brand_text" text,
	"category_id" text,
	"description" text,
	"condition" "part_condition" DEFAULT 'new' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"reserved_quantity" integer DEFAULT 0 NOT NULL,
	"unit" "stock_unit" DEFAULT 'piece' NOT NULL,
	"unit_price_paise" bigint,
	"gst_rate_percent" numeric(4, 2) DEFAULT '18' NOT NULL,
	"hsn_code" text,
	"min_order_quantity" integer DEFAULT 1 NOT NULL,
	"store_location" text,
	"status" "inventory_status" DEFAULT 'active' NOT NULL,
	"source" "inventory_source" DEFAULT 'manual' NOT NULL,
	"import_job_id" text,
	"last_confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(raw_part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(brand_text,'') || ' ' || coalesce(description,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_qty_nonneg" CHECK ("inventory_item"."quantity" >= 0 and "inventory_item"."reserved_quantity" >= 0 and "inventory_item"."reserved_quantity" <= "inventory_item"."quantity"),
	CONSTRAINT "inventory_price_nonneg" CHECK ("inventory_item"."unit_price_paise" is null or "inventory_item"."unit_price_paise" >= 0),
	CONSTRAINT "inventory_moq" CHECK ("inventory_item"."min_order_quantity" >= 1)
);
--> statement-breakpoint
CREATE TABLE "inventory_media" (
	"inventory_item_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "inventory_media_inventory_item_id_media_id_pk" PRIMARY KEY("inventory_item_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "legal_acceptance" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"organization_id" text,
	"document" "legal_document" NOT NULL,
	"version" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_asset" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_user_id" text,
	"organization_id" text,
	"provider" text DEFAULT 'imagekit' NOT NULL,
	"provider_file_id" text NOT NULL,
	"file_path" text NOT NULL,
	"url" text NOT NULL,
	"mime_type" text,
	"size_bytes" integer,
	"width" integer,
	"height" integer,
	"purpose" "media_purpose" NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_asset_providerFileId_unique" UNIQUE("provider_file_id")
);
--> statement-breakpoint
CREATE TABLE "message" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"sender_user_id" text,
	"sender_organization_id" text NOT NULL,
	"body" text,
	"media_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_not_empty" CHECK ("message"."body" is not null or "message"."media_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"organization_id" text,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"buyer_organization_id" text NOT NULL,
	"seller_organization_id" text NOT NULL,
	"request_id" text,
	"quote_id" text,
	"inventory_item_id" text,
	"placed_by_user_id" text NOT NULL,
	"status" "order_status" DEFAULT 'placed' NOT NULL,
	"fulfilment_mode" "fulfilment_mode" NOT NULL,
	"quantity" integer NOT NULL,
	"unit" "stock_unit" DEFAULT 'piece' NOT NULL,
	"unit_price_paise" bigint NOT NULL,
	"gst_rate_percent" numeric(4, 2) NOT NULL,
	"subtotal_paise" bigint NOT NULL,
	"cgst_paise" bigint DEFAULT 0 NOT NULL,
	"sgst_paise" bigint DEFAULT 0 NOT NULL,
	"igst_paise" bigint DEFAULT 0 NOT NULL,
	"delivery_fee_paise" bigint DEFAULT 0 NOT NULL,
	"total_paise" bigint NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"payment_terms" "payment_terms" NOT NULL,
	"payment_status" "payment_status" DEFAULT 'unpaid' NOT NULL,
	"buyer_po_number" text,
	"seller_invoice_number" text,
	"invoice_media_id" text,
	"buyer_snapshot" jsonb NOT NULL,
	"seller_snapshot" jsonb NOT NULL,
	"part_snapshot" jsonb NOT NULL,
	"delivery_address" text,
	"delivery_lat" double precision,
	"delivery_lng" double precision,
	"handover_code_hash" text,
	"handover_attempts" integer DEFAULT 0 NOT NULL,
	"expected_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_organization_id" text,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_code_unique" UNIQUE("code"),
	CONSTRAINT "order_quoteId_unique" UNIQUE("quote_id"),
	CONSTRAINT "order_parties_differ" CHECK ("order"."buyer_organization_id" <> "order"."seller_organization_id"),
	CONSTRAINT "order_qty_pos" CHECK ("order"."quantity" > 0),
	CONSTRAINT "order_total_nonneg" CHECK ("order"."total_paise" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_event" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"actor_user_id" text,
	"actor_organization_id" text,
	"from_status" "order_status",
	"to_status" "order_status" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part" (
	"id" text PRIMARY KEY NOT NULL,
	"category_id" text,
	"brand_id" text,
	"part_number" text NOT NULL,
	"normalized_part_number" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"specs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"hsn_code" text,
	"default_unit" "stock_unit" DEFAULT 'piece' NOT NULL,
	"is_verified" boolean DEFAULT false NOT NULL,
	"created_by_user_id" text,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(description,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part_alias" (
	"id" text PRIMARY KEY NOT NULL,
	"part_id" text NOT NULL,
	"alias" text NOT NULL,
	"normalized_alias" text NOT NULL,
	"kind" "alias_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part_category" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"hsn_hint" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "part_category_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "part_request" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"organization_id" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"part_id" text,
	"raw_part_number" text,
	"normalized_part_number" text,
	"brand_id" text,
	"brand_text" text,
	"category_id" text,
	"machine_info" text,
	"quantity" integer NOT NULL,
	"unit" "stock_unit" DEFAULT 'piece' NOT NULL,
	"acceptable_conditions" "part_condition"[] DEFAULT '{new}'::part_condition[] NOT NULL,
	"accept_equivalents" boolean DEFAULT true NOT NULL,
	"urgency" "request_urgency" DEFAULT 'urgent' NOT NULL,
	"needed_by" timestamp with time zone,
	"max_budget_paise" bigint,
	"delivery_preference" "delivery_preference" DEFAULT 'either' NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"search_radius_km" real DEFAULT 25 NOT NULL,
	"status" "request_status" DEFAULT 'open' NOT NULL,
	"closed_reason" text,
	"expires_at" timestamp with time zone NOT NULL,
	"recipients_count" integer DEFAULT 0 NOT NULL,
	"quotes_count" integer DEFAULT 0 NOT NULL,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(raw_part_number,'') || ' ' || coalesce(normalized_part_number,'') || ' ' || coalesce(brand_text,'') || ' ' || coalesce(description,'') || ' ' || coalesce(machine_info,''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_request_code_unique" UNIQUE("code"),
	CONSTRAINT "request_qty_pos" CHECK ("part_request"."quantity" > 0),
	CONSTRAINT "request_radius" CHECK ("part_request"."search_radius_km" > 0 and "part_request"."search_radius_km" <= 300)
);
--> statement-breakpoint
CREATE TABLE "push_token" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"platform" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_token_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "quote" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"inventory_item_id" text,
	"part_description" text NOT NULL,
	"part_number" text,
	"brand_text" text,
	"is_equivalent" boolean DEFAULT false NOT NULL,
	"condition" "part_condition" NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_paise" bigint NOT NULL,
	"gst_rate_percent" numeric(4, 2) DEFAULT '18' NOT NULL,
	"hsn_code" text,
	"delivery_fee_paise" bigint DEFAULT 0 NOT NULL,
	"fulfilment_mode" "fulfilment_mode" NOT NULL,
	"eta_minutes" integer NOT NULL,
	"warranty_days" integer DEFAULT 0 NOT NULL,
	"payment_terms" "payment_terms" DEFAULT 'cash_on_delivery' NOT NULL,
	"notes" text,
	"valid_until" timestamp with time zone NOT NULL,
	"status" "quote_status" DEFAULT 'submitted' NOT NULL,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quote_qty_pos" CHECK ("quote"."quantity" > 0),
	CONSTRAINT "quote_money_nonneg" CHECK ("quote"."unit_price_paise" >= 0 and "quote"."delivery_fee_paise" >= 0),
	CONSTRAINT "quote_eta_nonneg" CHECK ("quote"."eta_minutes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "report" (
	"id" text PRIMARY KEY NOT NULL,
	"reporter_user_id" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"status" "report_status" DEFAULT 'open' NOT NULL,
	"actioned_by_user_id" text,
	"action_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_media" (
	"request_id" text NOT NULL,
	"media_id" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "request_media_request_id_media_id_pk" PRIMARY KEY("request_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "request_recipient" (
	"request_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"reason" "match_reason" NOT NULL,
	"match_score" real DEFAULT 0 NOT NULL,
	"distance_km" real NOT NULL,
	"matched_item_id" text,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone,
	"declined_at" timestamp with time zone,
	"decline_reason" text,
	CONSTRAINT "request_recipient_request_id_organization_id_pk" PRIMARY KEY("request_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "review" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"reviewer_organization_id" text NOT NULL,
	"reviewee_organization_id" text NOT NULL,
	"reviewer_user_id" text,
	"rating" smallint NOT NULL,
	"part_as_described" boolean,
	"on_time" boolean,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_rating_range" CHECK ("review"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "thread" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text,
	"order_id" text,
	"buyer_organization_id" text NOT NULL,
	"seller_organization_id" text NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thread_read" (
	"thread_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"last_read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "thread_read_thread_id_organization_id_pk" PRIMARY KEY("thread_id","organization_id")
);
--> statement-breakpoint
CREATE TABLE "verification_document" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"document_type" "document_type" NOT NULL,
	"document_number" text,
	"media_id" text NOT NULL,
	"status" "document_status" DEFAULT 'pending' NOT NULL,
	"reviewer_note" text,
	"reviewed_by_user_id" text,
	"reviewed_at" timestamp with time zone,
	"uploaded_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_brand" ADD CONSTRAINT "business_brand_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_brand" ADD CONSTRAINT "business_brand_brand_id_brand_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brand"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_category" ADD CONSTRAINT "business_category_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_category" ADD CONSTRAINT "business_category_category_id_part_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."part_category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_profile" ADD CONSTRAINT "business_profile_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_profile" ADD CONSTRAINT "business_profile_industrial_area_id_industrial_area_id_fk" FOREIGN KEY ("industrial_area_id") REFERENCES "public"."industrial_area"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_profile" ADD CONSTRAINT "business_profile_verified_by_user_id_user_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_raised_by_organization_id_organization_id_fk" FOREIGN KEY ("raised_by_organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_raised_by_user_id_user_id_fk" FOREIGN KEY ("raised_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispute" ADD CONSTRAINT "dispute_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_job" ADD CONSTRAINT "import_job_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_job" ADD CONSTRAINT "import_job_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_part_id_part_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."part"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_brand_id_brand_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brand"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_category_id_part_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."part_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item" ADD CONSTRAINT "inventory_item_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_media" ADD CONSTRAINT "inventory_media_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_media" ADD CONSTRAINT "inventory_media_media_id_media_asset_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_asset"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptance" ADD CONSTRAINT "legal_acceptance_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_acceptance" ADD CONSTRAINT "legal_acceptance_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_asset" ADD CONSTRAINT "media_asset_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_asset" ADD CONSTRAINT "media_asset_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_thread_id_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_sender_user_id_user_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_media_id_media_asset_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_buyer_organization_id_organization_id_fk" FOREIGN KEY ("buyer_organization_id") REFERENCES "public"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_seller_organization_id_organization_id_fk" FOREIGN KEY ("seller_organization_id") REFERENCES "public"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_request_id_part_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."part_request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_quote_id_quote_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quote"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_placed_by_user_id_user_id_fk" FOREIGN KEY ("placed_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_invoice_media_id_media_asset_id_fk" FOREIGN KEY ("invoice_media_id") REFERENCES "public"."media_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_event" ADD CONSTRAINT "order_event_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_event" ADD CONSTRAINT "order_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part" ADD CONSTRAINT "part_category_id_part_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."part_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part" ADD CONSTRAINT "part_brand_id_brand_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brand"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part" ADD CONSTRAINT "part_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_alias" ADD CONSTRAINT "part_alias_part_id_part_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."part"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_category" ADD CONSTRAINT "part_category_parent_id_part_category_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."part_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_request" ADD CONSTRAINT "part_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_request" ADD CONSTRAINT "part_request_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_request" ADD CONSTRAINT "part_request_part_id_part_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."part"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_request" ADD CONSTRAINT "part_request_brand_id_brand_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brand"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_request" ADD CONSTRAINT "part_request_category_id_part_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."part_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_request_id_part_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."part_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quote" ADD CONSTRAINT "quote_inventory_item_id_inventory_item_id_fk" FOREIGN KEY ("inventory_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_reporter_user_id_user_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_actioned_by_user_id_user_id_fk" FOREIGN KEY ("actioned_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_media" ADD CONSTRAINT "request_media_request_id_part_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."part_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_media" ADD CONSTRAINT "request_media_media_id_media_asset_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_asset"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_recipient" ADD CONSTRAINT "request_recipient_request_id_part_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."part_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_recipient" ADD CONSTRAINT "request_recipient_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_recipient" ADD CONSTRAINT "request_recipient_matched_item_id_inventory_item_id_fk" FOREIGN KEY ("matched_item_id") REFERENCES "public"."inventory_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_reviewer_organization_id_organization_id_fk" FOREIGN KEY ("reviewer_organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_reviewee_organization_id_organization_id_fk" FOREIGN KEY ("reviewee_organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_reviewer_user_id_user_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread" ADD CONSTRAINT "thread_request_id_part_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."part_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread" ADD CONSTRAINT "thread_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread" ADD CONSTRAINT "thread_buyer_organization_id_organization_id_fk" FOREIGN KEY ("buyer_organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread" ADD CONSTRAINT "thread_seller_organization_id_organization_id_fk" FOREIGN KEY ("seller_organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_read" ADD CONSTRAINT "thread_read_thread_id_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_read" ADD CONSTRAINT "thread_read_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_document" ADD CONSTRAINT "verification_document_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_document" ADD CONSTRAINT "verification_document_media_id_media_asset_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_asset"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_document" ADD CONSTRAINT "verification_document_reviewed_by_user_id_user_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_document" ADD CONSTRAINT "verification_document_uploaded_by_user_id_user_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "invitation_organizationId_idx" ON "invitation" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "invitation_email_idx" ON "invitation" USING btree ("email");--> statement-breakpoint
CREATE INDEX "member_organizationId_idx" ON "member" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "member_userId_idx" ON "member" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_slug_uidx" ON "organization" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "audit_log_organization_id_created_at_index" ON "audit_log" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_entity_type_entity_id_index" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_actor_user_id_created_at_index" ON "audit_log" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "brand_name_trgm" ON "brand" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "business_brand_brand_id_index" ON "business_brand" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "business_category_category_id_index" ON "business_category" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "business_profile_lat_lng_index" ON "business_profile" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "business_profile_industrial_area_id_index" ON "business_profile" USING btree ("industrial_area_id");--> statement-breakpoint
CREATE INDEX "business_profile_verification_status_index" ON "business_profile" USING btree ("verification_status");--> statement-breakpoint
CREATE INDEX "dispute_order_id_index" ON "dispute" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "dispute_status_index" ON "dispute" USING btree ("status");--> statement-breakpoint
CREATE INDEX "import_job_organization_id_created_at_index" ON "import_job" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_item_organization_id_status_index" ON "inventory_item" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "inventory_item_part_id_index" ON "inventory_item" USING btree ("part_id");--> statement-breakpoint
CREATE INDEX "inventory_item_category_id_index" ON "inventory_item" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "inventory_pn_trgm" ON "inventory_item" USING gin ("normalized_part_number" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "inventory_title_trgm" ON "inventory_item" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "inventory_search" ON "inventory_item" USING gin ("search_vector");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_acceptance_user_id_document_version_organization_id_index" ON "legal_acceptance" USING btree ("user_id","document","version","organization_id");--> statement-breakpoint
CREATE INDEX "media_asset_organization_id_index" ON "media_asset" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "media_asset_owner_user_id_index" ON "media_asset" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "message_thread_id_created_at_index" ON "message" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "notification_user_id_created_at_index" ON "notification" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notification_unread" ON "notification" USING btree ("user_id") WHERE read_at is null;--> statement-breakpoint
CREATE INDEX "order_buyer_organization_id_status_created_at_index" ON "order" USING btree ("buyer_organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX "order_seller_organization_id_status_created_at_index" ON "order" USING btree ("seller_organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX "order_request_id_index" ON "order" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "order_event_order_id_created_at_index" ON "order_event" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "part_brand_id_normalized_part_number_index" ON "part" USING btree ("brand_id","normalized_part_number");--> statement-breakpoint
CREATE INDEX "part_pn_trgm" ON "part" USING gin ("normalized_part_number" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "part_search" ON "part" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "part_category_id_index" ON "part" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "part_alias_part_id_normalized_alias_index" ON "part_alias" USING btree ("part_id","normalized_alias");--> statement-breakpoint
CREATE INDEX "part_alias_trgm" ON "part_alias" USING gin ("normalized_alias" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "part_category_parent_id_index" ON "part_category" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "part_request_organization_id_status_created_at_index" ON "part_request" USING btree ("organization_id","status","created_at");--> statement-breakpoint
CREATE INDEX "part_request_status_expires_at_index" ON "part_request" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "part_request_lat_lng_index" ON "part_request" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "request_search" ON "part_request" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "push_token_user_id_index" ON "push_token" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "quote_request_id_status_index" ON "quote" USING btree ("request_id","status");--> statement-breakpoint
CREATE INDEX "quote_organization_id_created_at_index" ON "quote" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "quote_one_live_per_supplier" ON "quote" USING btree ("request_id","organization_id") WHERE status = 'submitted';--> statement-breakpoint
CREATE INDEX "report_status_created_at_index" ON "report" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "report_entity_type_entity_id_index" ON "report" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "request_recipient_organization_id_notified_at_index" ON "request_recipient" USING btree ("organization_id","notified_at");--> statement-breakpoint
CREATE UNIQUE INDEX "review_order_id_reviewer_organization_id_index" ON "review" USING btree ("order_id","reviewer_organization_id");--> statement-breakpoint
CREATE INDEX "review_reviewee_organization_id_created_at_index" ON "review" USING btree ("reviewee_organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "thread_request_id_seller_organization_id_index" ON "thread" USING btree ("request_id","seller_organization_id");--> statement-breakpoint
CREATE INDEX "thread_buyer_organization_id_last_message_at_index" ON "thread" USING btree ("buyer_organization_id","last_message_at");--> statement-breakpoint
CREATE INDEX "thread_seller_organization_id_last_message_at_index" ON "thread" USING btree ("seller_organization_id","last_message_at");--> statement-breakpoint
CREATE INDEX "verification_document_organization_id_index" ON "verification_document" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "verification_document_status_index" ON "verification_document" USING btree ("status");