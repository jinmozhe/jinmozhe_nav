CREATE TABLE `admin_config` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`session_version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `admin_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`session_version` integer NOT NULL,
	`ip_address` text DEFAULT '' NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admin_sessions_token_hash_unique` ON `admin_sessions` (`token_hash`);--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`icon_key` text,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`requires_login` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` (lower("name"));--> statement-breakpoint
CREATE INDEX `categories_sort_idx` ON `categories` (`sort_order`);--> statement-breakpoint
CREATE TABLE `site_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`username` text DEFAULT '' NOT NULL,
	`password` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "site_accounts_nonempty" CHECK(length("site_accounts"."username") + length("site_accounts"."password") + length("site_accounts"."notes") > 0)
);
--> statement-breakpoint
CREATE INDEX `site_accounts_site_id_idx` ON `site_accounts` (`site_id`);--> statement-breakpoint
CREATE TABLE `site_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`site_name` text DEFAULT '拾径导航' NOT NULL,
	`site_title` text DEFAULT '拾径导航 · 实用网站与在线工具导航' NOT NULL,
	`site_description` text DEFAULT '拾径导航汇集实用网站与在线工具，通过分类、标签和名称搜索，快速找到所需资源，让日常上网更省心。' NOT NULL,
	`site_keywords` text DEFAULT '拾径导航,网址导航,实用网站,在线工具,资源导航' NOT NULL,
	`site_logo_key` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `site_tags` (
	`site_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`site_id`, `tag_id`),
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `site_tags_tag_id_idx` ON `site_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_search` text NOT NULL,
	`url` text NOT NULL,
	`host` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`category_id` text,
	`logo_key` text,
	`sort_order` integer DEFAULT 1000000 NOT NULL,
	`is_published` integer DEFAULT false NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `sites_public_idx` ON `sites` (`deleted_at`,`is_published`,`category_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `sites_name_search_idx` ON `sites` (`name_search`);--> statement-breakpoint
CREATE INDEX `sites_host_idx` ON `sites` (`host`);--> statement-breakpoint
CREATE INDEX `sites_logo_key_idx` ON `sites` (`logo_key`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_name_unique` ON `tags` (lower("name"));--> statement-breakpoint
CREATE INDEX `tags_sort_idx` ON `tags` (`sort_order`);