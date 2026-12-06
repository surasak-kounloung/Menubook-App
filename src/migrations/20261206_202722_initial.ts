import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum_books_nav_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum_books_home_menu_buttons_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum_books_home_layout" AS ENUM('main', 'coolyag', 'picolaser');
  CREATE TYPE "public"."enum__books_v_version_nav_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum__books_v_version_home_menu_buttons_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum__books_v_version_home_layout" AS ENUM('main', 'coolyag', 'picolaser');
  CREATE TYPE "public"."enum_slide_pages_enabled_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum_slide_pages_slides_hotspots_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum__slide_pages_v_version_enabled_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum__slide_pages_v_version_slides_hotspots_link_type" AS ENUM('internal', 'external');
  CREATE TYPE "public"."enum_review_pages_enabled_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum_position_pages_enabled_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum_form_pages_enabled_locales" AS ENUM('th', 'en', 'cn');
  CREATE TYPE "public"."enum_form_pages_fields_type" AS ENUM('text', 'select');
  CREATE TYPE "public"."enum_users_role" AS ENUM('admin', 'editor');
  CREATE TABLE "books_nav" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"link_type" "enum_books_nav_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false
  );
  
  CREATE TABLE "books_home_banners" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer
  );
  
  CREATE TABLE "books_home_menu_buttons" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"label" varchar,
  	"label_accent" varchar,
  	"link_type" "enum_books_home_menu_buttons_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false
  );
  
  CREATE TABLE "books" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"is_root" boolean DEFAULT false,
  	"home_layout" "enum_books_home_layout" NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "books_locales" (
  	"home_background_id" integer,
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "books_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"locale" "_locales",
  	"books_id" integer,
  	"slide_pages_id" integer,
  	"review_pages_id" integer,
  	"position_pages_id" integer,
  	"form_pages_id" integer
  );
  
  CREATE TABLE "_books_v_version_nav" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"link_type" "enum__books_v_version_nav_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_books_v_version_home_banners" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_books_v_version_home_menu_buttons" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"label" varchar,
  	"label_accent" varchar,
  	"link_type" "enum__books_v_version_home_menu_buttons_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_books_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_name" varchar NOT NULL,
  	"version_slug" varchar NOT NULL,
  	"version_is_root" boolean DEFAULT false,
  	"version_home_layout" "enum__books_v_version_home_layout" NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_books_v_locales" (
  	"version_home_background_id" integer,
  	"version_meta_title" varchar,
  	"version_meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_books_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"locale" "_locales",
  	"books_id" integer,
  	"slide_pages_id" integer,
  	"review_pages_id" integer,
  	"position_pages_id" integer,
  	"form_pages_id" integer
  );
  
  CREATE TABLE "slide_pages_enabled_locales" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_slide_pages_enabled_locales",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "slide_pages_slides_hotspots" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"link_type" "enum_slide_pages_slides_hotspots_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false,
  	"x" numeric NOT NULL,
  	"y" numeric NOT NULL,
  	"width" numeric NOT NULL,
  	"height" numeric NOT NULL
  );
  
  CREATE TABLE "slide_pages_slides" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"visible" boolean DEFAULT true
  );
  
  CREATE TABLE "slide_pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"book_id" integer NOT NULL,
  	"slug" varchar NOT NULL,
  	"title" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "slide_pages_locales" (
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "slide_pages_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"locale" "_locales",
  	"books_id" integer,
  	"slide_pages_id" integer,
  	"review_pages_id" integer,
  	"position_pages_id" integer,
  	"form_pages_id" integer
  );
  
  CREATE TABLE "__slide_pages_v_version_enabled_locales_v" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__slide_pages_v_version_enabled_locales",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_slide_pages_v_version_slides_hotspots" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"link_type" "enum__slide_pages_v_version_slides_hotspots_link_type" DEFAULT 'internal',
  	"link_url" varchar,
  	"link_new_tab" boolean DEFAULT false,
  	"x" numeric NOT NULL,
  	"y" numeric NOT NULL,
  	"width" numeric NOT NULL,
  	"height" numeric NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_slide_pages_v_version_slides" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"image_id" integer,
  	"visible" boolean DEFAULT true,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_slide_pages_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_book_id" integer NOT NULL,
  	"version_slug" varchar NOT NULL,
  	"version_title" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_slide_pages_v_locales" (
  	"version_meta_title" varchar,
  	"version_meta_description" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "_slide_pages_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"locale" "_locales",
  	"books_id" integer,
  	"slide_pages_id" integer,
  	"review_pages_id" integer,
  	"position_pages_id" integer,
  	"form_pages_id" integer
  );
  
  CREATE TABLE "review_pages_enabled_locales" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_review_pages_enabled_locales",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "review_pages_filter_groups" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"two_column" boolean DEFAULT false
  );
  
  CREATE TABLE "review_pages_filter_groups_locales" (
  	"label" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "review_pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"book_id" integer NOT NULL,
  	"slug" varchar NOT NULL,
  	"title" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "review_pages_locales" (
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"heading" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "review_pages_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"review_categories_id" integer
  );
  
  CREATE TABLE "reviews_tags" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar NOT NULL
  );
  
  CREATE TABLE "reviews" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"_order" varchar,
  	"book_id" integer NOT NULL,
  	"visible" boolean DEFAULT true,
  	"card_image_id" integer NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "reviews_locales" (
  	"popup_image_id" integer,
  	"alt" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "reviews_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"review_categories_id" integer
  );
  
  CREATE TABLE "review_categories" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"book_id" integer NOT NULL,
  	"code" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "review_categories_locales" (
  	"label" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "position_pages_enabled_locales" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_position_pages_enabled_locales",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "position_pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"book_id" integer NOT NULL,
  	"slug" varchar NOT NULL,
  	"title" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "position_pages_locales" (
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"image_id" integer,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "form_pages_enabled_locales" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_form_pages_enabled_locales",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "form_pages_fields_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"value" varchar
  );
  
  CREATE TABLE "form_pages_fields" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"entry_name" varchar,
  	"type" "enum_form_pages_fields_type" DEFAULT 'text'
  );
  
  CREATE TABLE "form_pages_fields_locales" (
  	"label" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" varchar NOT NULL
  );
  
  CREATE TABLE "form_pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"book_id" integer NOT NULL,
  	"slug" varchar NOT NULL,
  	"title" varchar,
  	"form_action_url" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "form_pages_locales" (
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"heading" varchar,
  	"submit_label" varchar,
  	"success_message" varchar,
  	"error_message" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "media" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"alt" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric,
  	"sizes_slide_url" varchar,
  	"sizes_slide_width" numeric,
  	"sizes_slide_height" numeric,
  	"sizes_slide_mime_type" varchar,
  	"sizes_slide_filesize" numeric,
  	"sizes_slide_filename" varchar,
  	"sizes_thumb_url" varchar,
  	"sizes_thumb_width" numeric,
  	"sizes_thumb_height" numeric,
  	"sizes_thumb_mime_type" varchar,
  	"sizes_thumb_filesize" numeric,
  	"sizes_thumb_filename" varchar,
  	"sizes_card_url" varchar,
  	"sizes_card_width" numeric,
  	"sizes_card_height" numeric,
  	"sizes_card_mime_type" varchar,
  	"sizes_card_filesize" numeric,
  	"sizes_card_filename" varchar
  );
  
  CREATE TABLE "users_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  CREATE TABLE "users" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"role" "enum_users_role" DEFAULT 'editor' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "payload_kv" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"data" jsonb NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"global_slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"books_id" integer,
  	"slide_pages_id" integer,
  	"review_pages_id" integer,
  	"reviews_id" integer,
  	"review_categories_id" integer,
  	"position_pages_id" integer,
  	"form_pages_id" integer,
  	"media_id" integer,
  	"users_id" integer
  );
  
  CREATE TABLE "payload_preferences" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"value" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_preferences_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  CREATE TABLE "payload_migrations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"batch" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "site_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"logo_id" integer,
  	"favicon_id" integer,
  	"og_image_id" integer,
  	"site_url" varchar DEFAULT 'https://menubook.example.com' NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "site_settings_locales" (
  	"meta_title" varchar,
  	"meta_description" varchar,
  	"ui_back_label" varchar,
  	"ui_clear_label" varchar,
  	"ui_submit_label" varchar,
  	"ui_no_result_text" varchar,
  	"ui_search_prefix" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  ALTER TABLE "books_nav" ADD CONSTRAINT "books_nav_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_home_banners" ADD CONSTRAINT "books_home_banners_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "books_home_banners" ADD CONSTRAINT "books_home_banners_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_home_menu_buttons" ADD CONSTRAINT "books_home_menu_buttons_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "books_home_menu_buttons" ADD CONSTRAINT "books_home_menu_buttons_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_locales" ADD CONSTRAINT "books_locales_home_background_id_media_id_fk" FOREIGN KEY ("home_background_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "books_locales" ADD CONSTRAINT "books_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_books_fk" FOREIGN KEY ("books_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_slide_pages_fk" FOREIGN KEY ("slide_pages_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_review_pages_fk" FOREIGN KEY ("review_pages_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_position_pages_fk" FOREIGN KEY ("position_pages_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "books_rels" ADD CONSTRAINT "books_rels_form_pages_fk" FOREIGN KEY ("form_pages_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_version_nav" ADD CONSTRAINT "_books_v_version_nav_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_books_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_version_home_banners" ADD CONSTRAINT "_books_v_version_home_banners_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_books_v_version_home_banners" ADD CONSTRAINT "_books_v_version_home_banners_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_books_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_version_home_menu_buttons" ADD CONSTRAINT "_books_v_version_home_menu_buttons_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_books_v_version_home_menu_buttons" ADD CONSTRAINT "_books_v_version_home_menu_buttons_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_books_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v" ADD CONSTRAINT "_books_v_parent_id_books_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_books_v_locales" ADD CONSTRAINT "_books_v_locales_version_home_background_id_media_id_fk" FOREIGN KEY ("version_home_background_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_books_v_locales" ADD CONSTRAINT "_books_v_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_books_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_books_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_books_fk" FOREIGN KEY ("books_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_slide_pages_fk" FOREIGN KEY ("slide_pages_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_review_pages_fk" FOREIGN KEY ("review_pages_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_position_pages_fk" FOREIGN KEY ("position_pages_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_books_v_rels" ADD CONSTRAINT "_books_v_rels_form_pages_fk" FOREIGN KEY ("form_pages_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_enabled_locales" ADD CONSTRAINT "slide_pages_enabled_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_slides_hotspots" ADD CONSTRAINT "slide_pages_slides_hotspots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."slide_pages_slides"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_slides" ADD CONSTRAINT "slide_pages_slides_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "slide_pages_slides" ADD CONSTRAINT "slide_pages_slides_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages" ADD CONSTRAINT "slide_pages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "slide_pages_locales" ADD CONSTRAINT "slide_pages_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_books_fk" FOREIGN KEY ("books_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_slide_pages_fk" FOREIGN KEY ("slide_pages_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_review_pages_fk" FOREIGN KEY ("review_pages_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_position_pages_fk" FOREIGN KEY ("position_pages_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "slide_pages_rels" ADD CONSTRAINT "slide_pages_rels_form_pages_fk" FOREIGN KEY ("form_pages_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "__slide_pages_v_version_enabled_locales_v" ADD CONSTRAINT "__slide_pages_v_version_enabled_locales_v_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_slide_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_version_slides_hotspots" ADD CONSTRAINT "_slide_pages_v_version_slides_hotspots_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_slide_pages_v_version_slides"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_version_slides" ADD CONSTRAINT "_slide_pages_v_version_slides_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_version_slides" ADD CONSTRAINT "_slide_pages_v_version_slides_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_slide_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v" ADD CONSTRAINT "_slide_pages_v_parent_id_slide_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."slide_pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_slide_pages_v" ADD CONSTRAINT "_slide_pages_v_version_book_id_books_id_fk" FOREIGN KEY ("version_book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_locales" ADD CONSTRAINT "_slide_pages_v_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_slide_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_slide_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_books_fk" FOREIGN KEY ("books_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_slide_pages_fk" FOREIGN KEY ("slide_pages_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_review_pages_fk" FOREIGN KEY ("review_pages_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_position_pages_fk" FOREIGN KEY ("position_pages_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_slide_pages_v_rels" ADD CONSTRAINT "_slide_pages_v_rels_form_pages_fk" FOREIGN KEY ("form_pages_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages_enabled_locales" ADD CONSTRAINT "review_pages_enabled_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages_filter_groups" ADD CONSTRAINT "review_pages_filter_groups_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages_filter_groups_locales" ADD CONSTRAINT "review_pages_filter_groups_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."review_pages_filter_groups"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages" ADD CONSTRAINT "review_pages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_pages_locales" ADD CONSTRAINT "review_pages_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages_rels" ADD CONSTRAINT "review_pages_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_pages_rels" ADD CONSTRAINT "review_pages_rels_review_categories_fk" FOREIGN KEY ("review_categories_id") REFERENCES "public"."review_categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "reviews_tags" ADD CONSTRAINT "reviews_tags_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "reviews" ADD CONSTRAINT "reviews_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "reviews" ADD CONSTRAINT "reviews_card_image_id_media_id_fk" FOREIGN KEY ("card_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "reviews_locales" ADD CONSTRAINT "reviews_locales_popup_image_id_media_id_fk" FOREIGN KEY ("popup_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "reviews_locales" ADD CONSTRAINT "reviews_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "reviews_rels" ADD CONSTRAINT "reviews_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "reviews_rels" ADD CONSTRAINT "reviews_rels_review_categories_fk" FOREIGN KEY ("review_categories_id") REFERENCES "public"."review_categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "review_categories" ADD CONSTRAINT "review_categories_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_categories_locales" ADD CONSTRAINT "review_categories_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."review_categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "position_pages_enabled_locales" ADD CONSTRAINT "position_pages_enabled_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "position_pages" ADD CONSTRAINT "position_pages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "position_pages_locales" ADD CONSTRAINT "position_pages_locales_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "position_pages_locales" ADD CONSTRAINT "position_pages_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_pages_enabled_locales" ADD CONSTRAINT "form_pages_enabled_locales_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_pages_fields_options" ADD CONSTRAINT "form_pages_fields_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."form_pages_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_pages_fields" ADD CONSTRAINT "form_pages_fields_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_pages_fields_locales" ADD CONSTRAINT "form_pages_fields_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."form_pages_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "form_pages" ADD CONSTRAINT "form_pages_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "form_pages_locales" ADD CONSTRAINT "form_pages_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users_sessions" ADD CONSTRAINT "users_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_books_fk" FOREIGN KEY ("books_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_slide_pages_fk" FOREIGN KEY ("slide_pages_id") REFERENCES "public"."slide_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_pages_fk" FOREIGN KEY ("review_pages_id") REFERENCES "public"."review_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_reviews_fk" FOREIGN KEY ("reviews_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_categories_fk" FOREIGN KEY ("review_categories_id") REFERENCES "public"."review_categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_position_pages_fk" FOREIGN KEY ("position_pages_id") REFERENCES "public"."position_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_form_pages_fk" FOREIGN KEY ("form_pages_id") REFERENCES "public"."form_pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_favicon_id_media_id_fk" FOREIGN KEY ("favicon_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_og_image_id_media_id_fk" FOREIGN KEY ("og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings_locales" ADD CONSTRAINT "site_settings_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "books_nav_order_idx" ON "books_nav" USING btree ("_order");
  CREATE INDEX "books_nav_parent_id_idx" ON "books_nav" USING btree ("_parent_id");
  CREATE INDEX "books_nav_locale_idx" ON "books_nav" USING btree ("_locale");
  CREATE INDEX "books_home_banners_order_idx" ON "books_home_banners" USING btree ("_order");
  CREATE INDEX "books_home_banners_parent_id_idx" ON "books_home_banners" USING btree ("_parent_id");
  CREATE INDEX "books_home_banners_locale_idx" ON "books_home_banners" USING btree ("_locale");
  CREATE INDEX "books_home_banners_image_idx" ON "books_home_banners" USING btree ("image_id");
  CREATE INDEX "books_home_menu_buttons_order_idx" ON "books_home_menu_buttons" USING btree ("_order");
  CREATE INDEX "books_home_menu_buttons_parent_id_idx" ON "books_home_menu_buttons" USING btree ("_parent_id");
  CREATE INDEX "books_home_menu_buttons_locale_idx" ON "books_home_menu_buttons" USING btree ("_locale");
  CREATE INDEX "books_home_menu_buttons_image_idx" ON "books_home_menu_buttons" USING btree ("image_id");
  CREATE UNIQUE INDEX "books_slug_idx" ON "books" USING btree ("slug");
  CREATE INDEX "books_updated_at_idx" ON "books" USING btree ("updated_at");
  CREATE INDEX "books_created_at_idx" ON "books" USING btree ("created_at");
  CREATE INDEX "books_home_home_background_idx" ON "books_locales" USING btree ("home_background_id","_locale");
  CREATE UNIQUE INDEX "books_locales_locale_parent_id_unique" ON "books_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "books_locales_parent_id_idx" ON "books_locales" USING btree ("_parent_id");
  CREATE INDEX "books_rels_order_idx" ON "books_rels" USING btree ("order");
  CREATE INDEX "books_rels_parent_idx" ON "books_rels" USING btree ("parent_id");
  CREATE INDEX "books_rels_path_idx" ON "books_rels" USING btree ("path");
  CREATE INDEX "books_rels_locale_idx" ON "books_rels" USING btree ("locale");
  CREATE INDEX "books_rels_books_id_idx" ON "books_rels" USING btree ("books_id","locale");
  CREATE INDEX "books_rels_slide_pages_id_idx" ON "books_rels" USING btree ("slide_pages_id","locale");
  CREATE INDEX "books_rels_review_pages_id_idx" ON "books_rels" USING btree ("review_pages_id","locale");
  CREATE INDEX "books_rels_position_pages_id_idx" ON "books_rels" USING btree ("position_pages_id","locale");
  CREATE INDEX "books_rels_form_pages_id_idx" ON "books_rels" USING btree ("form_pages_id","locale");
  CREATE INDEX "_books_v_version_nav_order_idx" ON "_books_v_version_nav" USING btree ("_order");
  CREATE INDEX "_books_v_version_nav_parent_id_idx" ON "_books_v_version_nav" USING btree ("_parent_id");
  CREATE INDEX "_books_v_version_nav_locale_idx" ON "_books_v_version_nav" USING btree ("_locale");
  CREATE INDEX "_books_v_version_home_banners_order_idx" ON "_books_v_version_home_banners" USING btree ("_order");
  CREATE INDEX "_books_v_version_home_banners_parent_id_idx" ON "_books_v_version_home_banners" USING btree ("_parent_id");
  CREATE INDEX "_books_v_version_home_banners_locale_idx" ON "_books_v_version_home_banners" USING btree ("_locale");
  CREATE INDEX "_books_v_version_home_banners_image_idx" ON "_books_v_version_home_banners" USING btree ("image_id");
  CREATE INDEX "_books_v_version_home_menu_buttons_order_idx" ON "_books_v_version_home_menu_buttons" USING btree ("_order");
  CREATE INDEX "_books_v_version_home_menu_buttons_parent_id_idx" ON "_books_v_version_home_menu_buttons" USING btree ("_parent_id");
  CREATE INDEX "_books_v_version_home_menu_buttons_locale_idx" ON "_books_v_version_home_menu_buttons" USING btree ("_locale");
  CREATE INDEX "_books_v_version_home_menu_buttons_image_idx" ON "_books_v_version_home_menu_buttons" USING btree ("image_id");
  CREATE INDEX "_books_v_parent_idx" ON "_books_v" USING btree ("parent_id");
  CREATE INDEX "_books_v_version_version_slug_idx" ON "_books_v" USING btree ("version_slug");
  CREATE INDEX "_books_v_version_version_updated_at_idx" ON "_books_v" USING btree ("version_updated_at");
  CREATE INDEX "_books_v_version_version_created_at_idx" ON "_books_v" USING btree ("version_created_at");
  CREATE INDEX "_books_v_created_at_idx" ON "_books_v" USING btree ("created_at");
  CREATE INDEX "_books_v_updated_at_idx" ON "_books_v" USING btree ("updated_at");
  CREATE INDEX "_books_v_version_home_version_home_background_idx" ON "_books_v_locales" USING btree ("version_home_background_id","_locale");
  CREATE UNIQUE INDEX "_books_v_locales_locale_parent_id_unique" ON "_books_v_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_books_v_locales_parent_id_idx" ON "_books_v_locales" USING btree ("_parent_id");
  CREATE INDEX "_books_v_rels_order_idx" ON "_books_v_rels" USING btree ("order");
  CREATE INDEX "_books_v_rels_parent_idx" ON "_books_v_rels" USING btree ("parent_id");
  CREATE INDEX "_books_v_rels_path_idx" ON "_books_v_rels" USING btree ("path");
  CREATE INDEX "_books_v_rels_locale_idx" ON "_books_v_rels" USING btree ("locale");
  CREATE INDEX "_books_v_rels_books_id_idx" ON "_books_v_rels" USING btree ("books_id","locale");
  CREATE INDEX "_books_v_rels_slide_pages_id_idx" ON "_books_v_rels" USING btree ("slide_pages_id","locale");
  CREATE INDEX "_books_v_rels_review_pages_id_idx" ON "_books_v_rels" USING btree ("review_pages_id","locale");
  CREATE INDEX "_books_v_rels_position_pages_id_idx" ON "_books_v_rels" USING btree ("position_pages_id","locale");
  CREATE INDEX "_books_v_rels_form_pages_id_idx" ON "_books_v_rels" USING btree ("form_pages_id","locale");
  CREATE INDEX "slide_pages_enabled_locales_order_idx" ON "slide_pages_enabled_locales" USING btree ("order");
  CREATE INDEX "slide_pages_enabled_locales_parent_idx" ON "slide_pages_enabled_locales" USING btree ("parent_id");
  CREATE INDEX "slide_pages_slides_hotspots_order_idx" ON "slide_pages_slides_hotspots" USING btree ("_order");
  CREATE INDEX "slide_pages_slides_hotspots_parent_id_idx" ON "slide_pages_slides_hotspots" USING btree ("_parent_id");
  CREATE INDEX "slide_pages_slides_hotspots_locale_idx" ON "slide_pages_slides_hotspots" USING btree ("_locale");
  CREATE INDEX "slide_pages_slides_order_idx" ON "slide_pages_slides" USING btree ("_order");
  CREATE INDEX "slide_pages_slides_parent_id_idx" ON "slide_pages_slides" USING btree ("_parent_id");
  CREATE INDEX "slide_pages_slides_locale_idx" ON "slide_pages_slides" USING btree ("_locale");
  CREATE INDEX "slide_pages_slides_image_idx" ON "slide_pages_slides" USING btree ("image_id");
  CREATE INDEX "slide_pages_book_idx" ON "slide_pages" USING btree ("book_id");
  CREATE INDEX "slide_pages_slug_idx" ON "slide_pages" USING btree ("slug");
  CREATE INDEX "slide_pages_updated_at_idx" ON "slide_pages" USING btree ("updated_at");
  CREATE INDEX "slide_pages_created_at_idx" ON "slide_pages" USING btree ("created_at");
  CREATE UNIQUE INDEX "slide_pages_locales_locale_parent_id_unique" ON "slide_pages_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "slide_pages_locales_parent_id_idx" ON "slide_pages_locales" USING btree ("_parent_id");
  CREATE INDEX "slide_pages_rels_order_idx" ON "slide_pages_rels" USING btree ("order");
  CREATE INDEX "slide_pages_rels_parent_idx" ON "slide_pages_rels" USING btree ("parent_id");
  CREATE INDEX "slide_pages_rels_path_idx" ON "slide_pages_rels" USING btree ("path");
  CREATE INDEX "slide_pages_rels_locale_idx" ON "slide_pages_rels" USING btree ("locale");
  CREATE INDEX "slide_pages_rels_books_id_idx" ON "slide_pages_rels" USING btree ("books_id","locale");
  CREATE INDEX "slide_pages_rels_slide_pages_id_idx" ON "slide_pages_rels" USING btree ("slide_pages_id","locale");
  CREATE INDEX "slide_pages_rels_review_pages_id_idx" ON "slide_pages_rels" USING btree ("review_pages_id","locale");
  CREATE INDEX "slide_pages_rels_position_pages_id_idx" ON "slide_pages_rels" USING btree ("position_pages_id","locale");
  CREATE INDEX "slide_pages_rels_form_pages_id_idx" ON "slide_pages_rels" USING btree ("form_pages_id","locale");
  CREATE INDEX "__slide_pages_v_version_enabled_locales_v_order_idx" ON "__slide_pages_v_version_enabled_locales_v" USING btree ("order");
  CREATE INDEX "__slide_pages_v_version_enabled_locales_v_parent_idx" ON "__slide_pages_v_version_enabled_locales_v" USING btree ("parent_id");
  CREATE INDEX "_slide_pages_v_version_slides_hotspots_order_idx" ON "_slide_pages_v_version_slides_hotspots" USING btree ("_order");
  CREATE INDEX "_slide_pages_v_version_slides_hotspots_parent_id_idx" ON "_slide_pages_v_version_slides_hotspots" USING btree ("_parent_id");
  CREATE INDEX "_slide_pages_v_version_slides_hotspots_locale_idx" ON "_slide_pages_v_version_slides_hotspots" USING btree ("_locale");
  CREATE INDEX "_slide_pages_v_version_slides_order_idx" ON "_slide_pages_v_version_slides" USING btree ("_order");
  CREATE INDEX "_slide_pages_v_version_slides_parent_id_idx" ON "_slide_pages_v_version_slides" USING btree ("_parent_id");
  CREATE INDEX "_slide_pages_v_version_slides_locale_idx" ON "_slide_pages_v_version_slides" USING btree ("_locale");
  CREATE INDEX "_slide_pages_v_version_slides_image_idx" ON "_slide_pages_v_version_slides" USING btree ("image_id");
  CREATE INDEX "_slide_pages_v_parent_idx" ON "_slide_pages_v" USING btree ("parent_id");
  CREATE INDEX "_slide_pages_v_version_version_book_idx" ON "_slide_pages_v" USING btree ("version_book_id");
  CREATE INDEX "_slide_pages_v_version_version_slug_idx" ON "_slide_pages_v" USING btree ("version_slug");
  CREATE INDEX "_slide_pages_v_version_version_updated_at_idx" ON "_slide_pages_v" USING btree ("version_updated_at");
  CREATE INDEX "_slide_pages_v_version_version_created_at_idx" ON "_slide_pages_v" USING btree ("version_created_at");
  CREATE INDEX "_slide_pages_v_created_at_idx" ON "_slide_pages_v" USING btree ("created_at");
  CREATE INDEX "_slide_pages_v_updated_at_idx" ON "_slide_pages_v" USING btree ("updated_at");
  CREATE UNIQUE INDEX "_slide_pages_v_locales_locale_parent_id_unique" ON "_slide_pages_v_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "_slide_pages_v_locales_parent_id_idx" ON "_slide_pages_v_locales" USING btree ("_parent_id");
  CREATE INDEX "_slide_pages_v_rels_order_idx" ON "_slide_pages_v_rels" USING btree ("order");
  CREATE INDEX "_slide_pages_v_rels_parent_idx" ON "_slide_pages_v_rels" USING btree ("parent_id");
  CREATE INDEX "_slide_pages_v_rels_path_idx" ON "_slide_pages_v_rels" USING btree ("path");
  CREATE INDEX "_slide_pages_v_rels_locale_idx" ON "_slide_pages_v_rels" USING btree ("locale");
  CREATE INDEX "_slide_pages_v_rels_books_id_idx" ON "_slide_pages_v_rels" USING btree ("books_id","locale");
  CREATE INDEX "_slide_pages_v_rels_slide_pages_id_idx" ON "_slide_pages_v_rels" USING btree ("slide_pages_id","locale");
  CREATE INDEX "_slide_pages_v_rels_review_pages_id_idx" ON "_slide_pages_v_rels" USING btree ("review_pages_id","locale");
  CREATE INDEX "_slide_pages_v_rels_position_pages_id_idx" ON "_slide_pages_v_rels" USING btree ("position_pages_id","locale");
  CREATE INDEX "_slide_pages_v_rels_form_pages_id_idx" ON "_slide_pages_v_rels" USING btree ("form_pages_id","locale");
  CREATE INDEX "review_pages_enabled_locales_order_idx" ON "review_pages_enabled_locales" USING btree ("order");
  CREATE INDEX "review_pages_enabled_locales_parent_idx" ON "review_pages_enabled_locales" USING btree ("parent_id");
  CREATE INDEX "review_pages_filter_groups_order_idx" ON "review_pages_filter_groups" USING btree ("_order");
  CREATE INDEX "review_pages_filter_groups_parent_id_idx" ON "review_pages_filter_groups" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "review_pages_filter_groups_locales_locale_parent_id_unique" ON "review_pages_filter_groups_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "review_pages_filter_groups_locales_parent_id_idx" ON "review_pages_filter_groups_locales" USING btree ("_parent_id");
  CREATE INDEX "review_pages_book_idx" ON "review_pages" USING btree ("book_id");
  CREATE INDEX "review_pages_slug_idx" ON "review_pages" USING btree ("slug");
  CREATE INDEX "review_pages_updated_at_idx" ON "review_pages" USING btree ("updated_at");
  CREATE INDEX "review_pages_created_at_idx" ON "review_pages" USING btree ("created_at");
  CREATE UNIQUE INDEX "review_pages_locales_locale_parent_id_unique" ON "review_pages_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "review_pages_locales_parent_id_idx" ON "review_pages_locales" USING btree ("_parent_id");
  CREATE INDEX "review_pages_rels_order_idx" ON "review_pages_rels" USING btree ("order");
  CREATE INDEX "review_pages_rels_parent_idx" ON "review_pages_rels" USING btree ("parent_id");
  CREATE INDEX "review_pages_rels_path_idx" ON "review_pages_rels" USING btree ("path");
  CREATE INDEX "review_pages_rels_review_categories_id_idx" ON "review_pages_rels" USING btree ("review_categories_id");
  CREATE INDEX "reviews_tags_order_idx" ON "reviews_tags" USING btree ("_order");
  CREATE INDEX "reviews_tags_parent_id_idx" ON "reviews_tags" USING btree ("_parent_id");
  CREATE INDEX "reviews_tags_locale_idx" ON "reviews_tags" USING btree ("_locale");
  CREATE INDEX "reviews__order_idx" ON "reviews" USING btree ("_order");
  CREATE INDEX "reviews_book_idx" ON "reviews" USING btree ("book_id");
  CREATE INDEX "reviews_card_image_idx" ON "reviews" USING btree ("card_image_id");
  CREATE INDEX "reviews_updated_at_idx" ON "reviews" USING btree ("updated_at");
  CREATE INDEX "reviews_created_at_idx" ON "reviews" USING btree ("created_at");
  CREATE INDEX "reviews_popup_image_idx" ON "reviews_locales" USING btree ("popup_image_id","_locale");
  CREATE UNIQUE INDEX "reviews_locales_locale_parent_id_unique" ON "reviews_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "reviews_locales_parent_id_idx" ON "reviews_locales" USING btree ("_parent_id");
  CREATE INDEX "reviews_rels_order_idx" ON "reviews_rels" USING btree ("order");
  CREATE INDEX "reviews_rels_parent_idx" ON "reviews_rels" USING btree ("parent_id");
  CREATE INDEX "reviews_rels_path_idx" ON "reviews_rels" USING btree ("path");
  CREATE INDEX "reviews_rels_review_categories_id_idx" ON "reviews_rels" USING btree ("review_categories_id");
  CREATE INDEX "review_categories_book_idx" ON "review_categories" USING btree ("book_id");
  CREATE INDEX "review_categories_code_idx" ON "review_categories" USING btree ("code");
  CREATE INDEX "review_categories_updated_at_idx" ON "review_categories" USING btree ("updated_at");
  CREATE INDEX "review_categories_created_at_idx" ON "review_categories" USING btree ("created_at");
  CREATE UNIQUE INDEX "review_categories_locales_locale_parent_id_unique" ON "review_categories_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "review_categories_locales_parent_id_idx" ON "review_categories_locales" USING btree ("_parent_id");
  CREATE INDEX "position_pages_enabled_locales_order_idx" ON "position_pages_enabled_locales" USING btree ("order");
  CREATE INDEX "position_pages_enabled_locales_parent_idx" ON "position_pages_enabled_locales" USING btree ("parent_id");
  CREATE INDEX "position_pages_book_idx" ON "position_pages" USING btree ("book_id");
  CREATE INDEX "position_pages_slug_idx" ON "position_pages" USING btree ("slug");
  CREATE INDEX "position_pages_updated_at_idx" ON "position_pages" USING btree ("updated_at");
  CREATE INDEX "position_pages_created_at_idx" ON "position_pages" USING btree ("created_at");
  CREATE INDEX "position_pages_image_idx" ON "position_pages_locales" USING btree ("image_id","_locale");
  CREATE UNIQUE INDEX "position_pages_locales_locale_parent_id_unique" ON "position_pages_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "position_pages_locales_parent_id_idx" ON "position_pages_locales" USING btree ("_parent_id");
  CREATE INDEX "form_pages_enabled_locales_order_idx" ON "form_pages_enabled_locales" USING btree ("order");
  CREATE INDEX "form_pages_enabled_locales_parent_idx" ON "form_pages_enabled_locales" USING btree ("parent_id");
  CREATE INDEX "form_pages_fields_options_order_idx" ON "form_pages_fields_options" USING btree ("_order");
  CREATE INDEX "form_pages_fields_options_parent_id_idx" ON "form_pages_fields_options" USING btree ("_parent_id");
  CREATE INDEX "form_pages_fields_order_idx" ON "form_pages_fields" USING btree ("_order");
  CREATE INDEX "form_pages_fields_parent_id_idx" ON "form_pages_fields" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "form_pages_fields_locales_locale_parent_id_unique" ON "form_pages_fields_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "form_pages_fields_locales_parent_id_idx" ON "form_pages_fields_locales" USING btree ("_parent_id");
  CREATE INDEX "form_pages_book_idx" ON "form_pages" USING btree ("book_id");
  CREATE INDEX "form_pages_slug_idx" ON "form_pages" USING btree ("slug");
  CREATE INDEX "form_pages_updated_at_idx" ON "form_pages" USING btree ("updated_at");
  CREATE INDEX "form_pages_created_at_idx" ON "form_pages" USING btree ("created_at");
  CREATE UNIQUE INDEX "form_pages_locales_locale_parent_id_unique" ON "form_pages_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "form_pages_locales_parent_id_idx" ON "form_pages_locales" USING btree ("_parent_id");
  CREATE INDEX "media_updated_at_idx" ON "media" USING btree ("updated_at");
  CREATE INDEX "media_created_at_idx" ON "media" USING btree ("created_at");
  CREATE UNIQUE INDEX "media_filename_idx" ON "media" USING btree ("filename");
  CREATE INDEX "media_sizes_slide_sizes_slide_filename_idx" ON "media" USING btree ("sizes_slide_filename");
  CREATE INDEX "media_sizes_thumb_sizes_thumb_filename_idx" ON "media" USING btree ("sizes_thumb_filename");
  CREATE INDEX "media_sizes_card_sizes_card_filename_idx" ON "media" USING btree ("sizes_card_filename");
  CREATE INDEX "users_sessions_order_idx" ON "users_sessions" USING btree ("_order");
  CREATE INDEX "users_sessions_parent_id_idx" ON "users_sessions" USING btree ("_parent_id");
  CREATE INDEX "users_updated_at_idx" ON "users" USING btree ("updated_at");
  CREATE INDEX "users_created_at_idx" ON "users" USING btree ("created_at");
  CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "payload_kv" USING btree ("key");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_books_id_idx" ON "payload_locked_documents_rels" USING btree ("books_id");
  CREATE INDEX "payload_locked_documents_rels_slide_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("slide_pages_id");
  CREATE INDEX "payload_locked_documents_rels_review_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("review_pages_id");
  CREATE INDEX "payload_locked_documents_rels_reviews_id_idx" ON "payload_locked_documents_rels" USING btree ("reviews_id");
  CREATE INDEX "payload_locked_documents_rels_review_categories_id_idx" ON "payload_locked_documents_rels" USING btree ("review_categories_id");
  CREATE INDEX "payload_locked_documents_rels_position_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("position_pages_id");
  CREATE INDEX "payload_locked_documents_rels_form_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("form_pages_id");
  CREATE INDEX "payload_locked_documents_rels_media_id_idx" ON "payload_locked_documents_rels" USING btree ("media_id");
  CREATE INDEX "payload_locked_documents_rels_users_id_idx" ON "payload_locked_documents_rels" USING btree ("users_id");
  CREATE INDEX "payload_preferences_key_idx" ON "payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_users_id_idx" ON "payload_preferences_rels" USING btree ("users_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "payload_migrations" USING btree ("created_at");
  CREATE INDEX "site_settings_logo_idx" ON "site_settings" USING btree ("logo_id");
  CREATE INDEX "site_settings_favicon_idx" ON "site_settings" USING btree ("favicon_id");
  CREATE INDEX "site_settings_og_image_idx" ON "site_settings" USING btree ("og_image_id");
  CREATE UNIQUE INDEX "site_settings_locales_locale_parent_id_unique" ON "site_settings_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "site_settings_locales_parent_id_idx" ON "site_settings_locales" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "books_nav" CASCADE;
  DROP TABLE "books_home_banners" CASCADE;
  DROP TABLE "books_home_menu_buttons" CASCADE;
  DROP TABLE "books" CASCADE;
  DROP TABLE "books_locales" CASCADE;
  DROP TABLE "books_rels" CASCADE;
  DROP TABLE "_books_v_version_nav" CASCADE;
  DROP TABLE "_books_v_version_home_banners" CASCADE;
  DROP TABLE "_books_v_version_home_menu_buttons" CASCADE;
  DROP TABLE "_books_v" CASCADE;
  DROP TABLE "_books_v_locales" CASCADE;
  DROP TABLE "_books_v_rels" CASCADE;
  DROP TABLE "slide_pages_enabled_locales" CASCADE;
  DROP TABLE "slide_pages_slides_hotspots" CASCADE;
  DROP TABLE "slide_pages_slides" CASCADE;
  DROP TABLE "slide_pages" CASCADE;
  DROP TABLE "slide_pages_locales" CASCADE;
  DROP TABLE "slide_pages_rels" CASCADE;
  DROP TABLE "__slide_pages_v_version_enabled_locales_v" CASCADE;
  DROP TABLE "_slide_pages_v_version_slides_hotspots" CASCADE;
  DROP TABLE "_slide_pages_v_version_slides" CASCADE;
  DROP TABLE "_slide_pages_v" CASCADE;
  DROP TABLE "_slide_pages_v_locales" CASCADE;
  DROP TABLE "_slide_pages_v_rels" CASCADE;
  DROP TABLE "review_pages_enabled_locales" CASCADE;
  DROP TABLE "review_pages_filter_groups" CASCADE;
  DROP TABLE "review_pages_filter_groups_locales" CASCADE;
  DROP TABLE "review_pages" CASCADE;
  DROP TABLE "review_pages_locales" CASCADE;
  DROP TABLE "review_pages_rels" CASCADE;
  DROP TABLE "reviews_tags" CASCADE;
  DROP TABLE "reviews" CASCADE;
  DROP TABLE "reviews_locales" CASCADE;
  DROP TABLE "reviews_rels" CASCADE;
  DROP TABLE "review_categories" CASCADE;
  DROP TABLE "review_categories_locales" CASCADE;
  DROP TABLE "position_pages_enabled_locales" CASCADE;
  DROP TABLE "position_pages" CASCADE;
  DROP TABLE "position_pages_locales" CASCADE;
  DROP TABLE "form_pages_enabled_locales" CASCADE;
  DROP TABLE "form_pages_fields_options" CASCADE;
  DROP TABLE "form_pages_fields" CASCADE;
  DROP TABLE "form_pages_fields_locales" CASCADE;
  DROP TABLE "form_pages" CASCADE;
  DROP TABLE "form_pages_locales" CASCADE;
  DROP TABLE "media" CASCADE;
  DROP TABLE "users_sessions" CASCADE;
  DROP TABLE "users" CASCADE;
  DROP TABLE "payload_kv" CASCADE;
  DROP TABLE "payload_locked_documents" CASCADE;
  DROP TABLE "payload_locked_documents_rels" CASCADE;
  DROP TABLE "payload_preferences" CASCADE;
  DROP TABLE "payload_preferences_rels" CASCADE;
  DROP TABLE "payload_migrations" CASCADE;
  DROP TABLE "site_settings" CASCADE;
  DROP TABLE "site_settings_locales" CASCADE;
  DROP TYPE "public"."_locales";
  DROP TYPE "public"."enum_books_nav_link_type";
  DROP TYPE "public"."enum_books_home_menu_buttons_link_type";
  DROP TYPE "public"."enum_books_home_layout";
  DROP TYPE "public"."enum__books_v_version_nav_link_type";
  DROP TYPE "public"."enum__books_v_version_home_menu_buttons_link_type";
  DROP TYPE "public"."enum__books_v_version_home_layout";
  DROP TYPE "public"."enum_slide_pages_enabled_locales";
  DROP TYPE "public"."enum_slide_pages_slides_hotspots_link_type";
  DROP TYPE "public"."enum__slide_pages_v_version_enabled_locales";
  DROP TYPE "public"."enum__slide_pages_v_version_slides_hotspots_link_type";
  DROP TYPE "public"."enum_review_pages_enabled_locales";
  DROP TYPE "public"."enum_position_pages_enabled_locales";
  DROP TYPE "public"."enum_form_pages_enabled_locales";
  DROP TYPE "public"."enum_form_pages_fields_type";
  DROP TYPE "public"."enum_users_role";`)
}
