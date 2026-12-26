ALTER TABLE `transcript` ADD `until` integer;--> statement-breakpoint
ALTER TABLE `transcript` ADD `in_browser` integer DEFAULT false NOT NULL;