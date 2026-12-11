ALTER TABLE `private_sites` ADD `logo_key` text;--> statement-breakpoint
CREATE INDEX `private_sites_logo_key_idx` ON `private_sites` (`logo_key`);