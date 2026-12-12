CREATE TABLE `reading_position` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`file_id` text NOT NULL,
	`locator` text NOT NULL,
	`fraction` real NOT NULL,
	`reached_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "reading_position_fraction_check" CHECK("reading_position"."fraction" between 0 and 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reading_position_user_file_idx` ON `reading_position` (`user_id`,`file_id`);