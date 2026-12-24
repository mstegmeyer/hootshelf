PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_mark` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`file_id` text,
	`format` text NOT NULL,
	`kind` text DEFAULT 'bookmark' NOT NULL,
	`colour` text,
	`shared_at` integer,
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
	CONSTRAINT "mark_format_check" CHECK("__new_mark"."format" in ('epub', 'pdf', 'audio')),
	CONSTRAINT "mark_time_check" CHECK(("__new_mark"."time" is null) = ("__new_mark"."duration" is null) and ("__new_mark"."format" = 'audio') = ("__new_mark"."time" is not null)),
	CONSTRAINT "mark_kind_check" CHECK("__new_mark"."kind" in ('bookmark', 'highlight')),
	CONSTRAINT "mark_highlight_check" CHECK(("__new_mark"."kind" = 'highlight') = ("__new_mark"."colour" is not null) and ("__new_mark"."kind" = 'highlight' or "__new_mark"."shared_at" is null) and ("__new_mark"."kind" = 'bookmark' or "__new_mark"."format" = 'epub')),
	CONSTRAINT "mark_colour_check" CHECK("__new_mark"."colour" in ('yellow', 'green', 'blue', 'pink'))
);
--> statement-breakpoint
INSERT INTO `__new_mark`("id", "user_id", "book_id", "file_id", "format", "locator", "time", "duration", "note", "found", "created_at", "updated_at") SELECT "id", "user_id", "book_id", "file_id", "format", "locator", "time", "duration", "note", "found", "created_at", "updated_at" FROM `mark`;--> statement-breakpoint
DROP TABLE `mark`;--> statement-breakpoint
ALTER TABLE `__new_mark` RENAME TO `mark`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `mark_user_book_idx` ON `mark` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `mark_book_format_idx` ON `mark` (`book_id`,`format`);--> statement-breakpoint
CREATE INDEX `mark_file_id_idx` ON `mark` (`file_id`);