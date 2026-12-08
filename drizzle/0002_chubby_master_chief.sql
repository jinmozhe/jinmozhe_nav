CREATE TABLE `private_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `private_sites_url_unique` ON `private_sites` (`url`);--> statement-breakpoint
CREATE INDEX `private_sites_sort_idx` ON `private_sites` (`is_active`,`sort_order`);--> statement-breakpoint
ALTER TABLE `site_settings` ADD `private_nav_slug` text DEFAULT 'x' NOT NULL;