CREATE TABLE "participant_group" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "draw" ADD COLUMN "group_id" integer;--> statement-breakpoint
ALTER TABLE "participant" ADD COLUMN "group_id" integer;--> statement-breakpoint
ALTER TABLE "draw" ADD CONSTRAINT "draw_group_id_participant_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."participant_group"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participant" ADD CONSTRAINT "participant_group_id_participant_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."participant_group"("id") ON DELETE set null ON UPDATE no action;