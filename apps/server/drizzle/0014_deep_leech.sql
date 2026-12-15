CREATE TABLE `series` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`folded_name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `series_folded_name_idx` ON `series` (`folded_name`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_book` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`subtitle` text,
	`authors` text DEFAULT '[]' NOT NULL,
	`sort_key` text DEFAULT '' NOT NULL,
	`folded_title` text DEFAULT '' NOT NULL,
	`folded_sort_key` text DEFAULT '' NOT NULL,
	`folded_search_text` text DEFAULT '' NOT NULL,
	`description` text,
	`page_count` integer,
	`duration` integer,
	`published_year` integer,
	`language` text,
	`cover_path` text,
	`metadata_source` text DEFAULT '[]' NOT NULL,
	`genre_id` text,
	`series_id` text,
	`series_position` real,
	`created_at` integer NOT NULL,
	`created_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`genre_id`) REFERENCES `genre`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`series_id`) REFERENCES `series`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "book_page_count_check" CHECK("__new_book"."page_count" is null or "__new_book"."page_count" > 0),
	CONSTRAINT "book_duration_check" CHECK("__new_book"."duration" is null or "__new_book"."duration" > 0),
	CONSTRAINT "book_series_position_check" CHECK("__new_book"."series_position" is null or "__new_book"."series_position" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_book`("id", "title", "subtitle", "authors", "sort_key", "folded_title", "folded_sort_key", "folded_search_text", "description", "page_count", "duration", "published_year", "language", "cover_path", "metadata_source", "genre_id", "created_at", "created_by", "updated_at") SELECT "id", "title", "subtitle", "authors", "sort_key", "folded_title", "folded_sort_key", "folded_search_text", "description", "page_count", "duration", "published_year", "language", "cover_path", "metadata_source", "genre_id", "created_at", "created_by", "updated_at" FROM `book`;--> statement-breakpoint
DROP TABLE `book`;--> statement-breakpoint
ALTER TABLE `__new_book` RENAME TO `book`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `book_folded_title_idx` ON `book` (`folded_title`);--> statement-breakpoint
CREATE INDEX `book_folded_sort_key_idx` ON `book` (`folded_sort_key`,`folded_title`);--> statement-breakpoint
CREATE INDEX `book_created_at_idx` ON `book` (`created_at`);--> statement-breakpoint
CREATE INDEX `book_genre_id_idx` ON `book` (`genre_id`);--> statement-breakpoint
CREATE INDEX `book_series_id_idx` ON `book` (`series_id`,`series_position`);