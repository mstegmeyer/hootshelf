CREATE TABLE `mark` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`file_id` text,
	`format` text NOT NULL,
	`locator` text NOT NULL,
	`time` integer,
	`duration` integer,
	`note` text,
	`found` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "mark_format_check" CHECK("mark"."format" in ('epub', 'pdf', 'audio')),
	CONSTRAINT "mark_time_check" CHECK(("mark"."time" is null) = ("mark"."duration" is null) and ("mark"."format" = 'audio') = ("mark"."time" is not null))
);
--> statement-breakpoint
CREATE INDEX `mark_user_book_idx` ON `mark` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `mark_book_format_idx` ON `mark` (`book_id`,`format`);--> statement-breakpoint
CREATE INDEX `mark_file_id_idx` ON `mark` (`file_id`);