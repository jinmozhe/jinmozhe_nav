CREATE TABLE `private_site_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`private_site_id` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`username` text DEFAULT '' NOT NULL,
	`password` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`private_site_id`) REFERENCES `private_sites`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "private_site_accounts_nonempty" CHECK(length("private_site_accounts"."username") + length("private_site_accounts"."password") + length("private_site_accounts"."notes") > 0)
);
--> statement-breakpoint
CREATE INDEX `private_site_accounts_site_id_idx` ON `private_site_accounts` (`private_site_id`);