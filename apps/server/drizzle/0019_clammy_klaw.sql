CREATE TABLE `book_file_digest` (
	`file_id` text NOT NULL,
	`digest` text NOT NULL,
	PRIMARY KEY(`file_id`, `digest`),
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `book_file_digest_digest_idx` ON `book_file_digest` (`digest`);--> statement-breakpoint
CREATE TABLE `kosync_place` (
	`user_id` text NOT NULL,
	`file_id` text NOT NULL,
	`device_id` text NOT NULL,
	`device` text NOT NULL,
	`digest` text NOT NULL,
	`percentage` real NOT NULL,
	`progress` text NOT NULL,
	`reached_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `file_id`, `device_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kosync_place_file_id_idx` ON `kosync_place` (`file_id`);--> statement-breakpoint
ALTER TABLE `app_password` ADD `key_hashes` text;--> statement-breakpoint
ALTER TABLE `app_password` ADD `unknown_book_at` integer;