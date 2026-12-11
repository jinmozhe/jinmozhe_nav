CREATE TABLE `private_site_tags` (
	`private_site_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`private_site_id`, `tag_id`),
	FOREIGN KEY (`private_site_id`) REFERENCES `private_sites`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `private_tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `private_site_tags_tag_id_idx` ON `private_site_tags` (`tag_id`);--> statement-breakpoint
CREATE TABLE `private_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `private_tags_name_unique` ON `private_tags` (lower("name"));--> statement-breakpoint
CREATE INDEX `private_tags_sort_idx` ON `private_tags` (`sort_order`);