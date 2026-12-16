import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * A review's single "แสดง" checkbox becomes the list of languages it shows in. A review that was shown (only `false`
 * hid one) shows in every language, a hidden one in none, so the public pages stay as they were. A saved list-column
 * choice for reviews keeps the column under its new name, and a saved sort on the old field is dropped.
 */
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_reviews_show_in" AS ENUM('th', 'en', 'cn');
  CREATE TABLE "reviews_show_in" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_reviews_show_in",
  	"id" serial PRIMARY KEY NOT NULL
  );

  ALTER TABLE "reviews_show_in" ADD CONSTRAINT "reviews_show_in_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "reviews_show_in_order_idx" ON "reviews_show_in" USING btree ("order");
  CREATE INDEX "reviews_show_in_parent_idx" ON "reviews_show_in" USING btree ("parent_id");

  INSERT INTO "reviews_show_in" ("order", "parent_id", "value")
    SELECT l."order", r."id", l."value"::"enum_reviews_show_in"
    FROM "reviews" r CROSS JOIN (VALUES (1, 'th'), (2, 'en'), (3, 'cn')) AS l("order", "value")
    WHERE r."visible" IS DISTINCT FROM false
    ORDER BY r."id", l."order";

  UPDATE "payload_preferences"
    SET "value" = jsonb_set("value", '{columns}', (
      SELECT coalesce(jsonb_agg(CASE WHEN c->>'accessor' = 'visible' THEN jsonb_set(c, '{accessor}', '"showIn"') ELSE c END ORDER BY n), '[]'::jsonb)
      FROM jsonb_array_elements("value"->'columns') WITH ORDINALITY AS e(c, n)
    ))
    WHERE "key" = 'collection-reviews' AND jsonb_typeof("value"->'columns') = 'array';
  UPDATE "payload_preferences" SET "value" = "value" - 'sort'
    WHERE "key" = 'collection-reviews' AND "value"->>'sort' IN ('visible', '-visible');

  ALTER TABLE "reviews" DROP COLUMN "visible";`)
}

/** Back to the checkbox: a review shown in at least one language is shown, one shown in none is hidden. */
export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "reviews" ADD COLUMN "visible" boolean DEFAULT true;
  UPDATE "reviews" r SET "visible" = EXISTS (SELECT 1 FROM "reviews_show_in" s WHERE s."parent_id" = r."id");
  UPDATE "payload_preferences"
    SET "value" = jsonb_set("value", '{columns}', (
      SELECT coalesce(jsonb_agg(CASE WHEN c->>'accessor' = 'showIn' THEN jsonb_set(c, '{accessor}', '"visible"') ELSE c END ORDER BY n), '[]'::jsonb)
      FROM jsonb_array_elements("value"->'columns') WITH ORDINALITY AS e(c, n)
    ))
    WHERE "key" = 'collection-reviews' AND jsonb_typeof("value"->'columns') = 'array';
  DROP TABLE "reviews_show_in" CASCADE;
  DROP TYPE "public"."enum_reviews_show_in";`)
}
