CREATE TYPE "public"."delivery_status" AS ENUM('booked', 'picked_up', 'in_transit', 'delivered', 'cancelled');--> statement-breakpoint
CREATE TABLE "delivery_event" (
	"id" text PRIMARY KEY NOT NULL,
	"delivery_id" text NOT NULL,
	"status" "delivery_status" NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_delivery" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"status" "delivery_status" DEFAULT 'booked' NOT NULL,
	"rider_name" text NOT NULL,
	"rider_phone" text NOT NULL,
	"vehicle_number" text,
	"tracking_token" text NOT NULL,
	"pickup_label" text,
	"pickup_lat" double precision,
	"pickup_lng" double precision,
	"drop_label" text,
	"drop_lat" double precision,
	"drop_lng" double precision,
	"current_lat" double precision,
	"current_lng" double precision,
	"last_location_at" timestamp with time zone,
	"location_note" text,
	"booked_by_user_id" text,
	"started_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_delivery_orderId_unique" UNIQUE("order_id"),
	CONSTRAINT "order_delivery_trackingToken_unique" UNIQUE("tracking_token")
);
--> statement-breakpoint
ALTER TABLE "delivery_event" ADD CONSTRAINT "delivery_event_delivery_id_order_delivery_id_fk" FOREIGN KEY ("delivery_id") REFERENCES "public"."order_delivery"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_delivery" ADD CONSTRAINT "order_delivery_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_delivery" ADD CONSTRAINT "order_delivery_booked_by_user_id_user_id_fk" FOREIGN KEY ("booked_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_event_delivery_id_created_at_index" ON "delivery_event" USING btree ("delivery_id","created_at");--> statement-breakpoint
CREATE INDEX "order_delivery_status_index" ON "order_delivery" USING btree ("status");