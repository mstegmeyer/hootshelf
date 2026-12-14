-- Rows of older databases that the new checks would refuse. A count of zero
-- or less means none is known.
UPDATE `book` SET `page_count` = NULL WHERE `page_count` <= 0;--> statement-breakpoint
UPDATE `book` SET `duration` = NULL WHERE `duration` <= 0;--> statement-breakpoint
UPDATE `reading_progress` SET `page` = 0 WHERE `page` < 0;--> statement-breakpoint
UPDATE `reading_progress` SET `time` = 0 WHERE `time` < 0;--> statement-breakpoint
-- A loan that ended before it started ended the day it started.
UPDATE `loan` SET `ended_on` = `started_on` WHERE `ended_on` < `started_on`;--> statement-breakpoint
-- A copy lent out twice stays lent in its newest loan; the older ones end
-- the day the newest started.
UPDATE `loan` SET `ended_on` = (
	SELECT max(`newer`.`started_on`) FROM `loan` AS `newer`
	WHERE `newer`.`copy_id` = `loan`.`copy_id` AND `newer`.`ended_on` IS NULL
)
WHERE `copy_id` IS NOT NULL AND `ended_on` IS NULL AND `id` <> (
	SELECT `newest`.`id` FROM `loan` AS `newest`
	WHERE `newest`.`copy_id` = `loan`.`copy_id` AND `newest`.`ended_on` IS NULL
	ORDER BY `newest`.`started_on` DESC, `newest`.`id` DESC LIMIT 1
);--> statement-breakpoint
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
	`metadata_source` text,
	`genre_id` text,
	`created_at` integer NOT NULL,
	`created_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`genre_id`) REFERENCES `genre`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "book_page_count_check" CHECK("__new_book"."page_count" is null or "__new_book"."page_count" > 0),
	CONSTRAINT "book_duration_check" CHECK("__new_book"."duration" is null or "__new_book"."duration" > 0)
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
CREATE TABLE `__new_loan` (
	`id` text PRIMARY KEY NOT NULL,
	`direction` text NOT NULL,
	`book_id` text NOT NULL,
	`copy_id` text,
	`contact_id` text NOT NULL,
	`started_on` text NOT NULL,
	`ended_on` text,
	`note` text,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`copy_id`) REFERENCES `copy`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "loan_direction_check" CHECK("__new_loan"."direction" = 'lent' or "__new_loan"."copy_id" is null),
	CONSTRAINT "loan_direction_value_check" CHECK("__new_loan"."direction" in ('lent', 'borrowed')),
	CONSTRAINT "loan_dates_check" CHECK("__new_loan"."ended_on" is null or "__new_loan"."ended_on" >= "__new_loan"."started_on")
);
--> statement-breakpoint
INSERT INTO `__new_loan`("id", "direction", "book_id", "copy_id", "contact_id", "started_on", "ended_on", "note") SELECT "id", "direction", "book_id", "copy_id", "contact_id", "started_on", "ended_on", "note" FROM `loan`;--> statement-breakpoint
DROP TABLE `loan`;--> statement-breakpoint
ALTER TABLE `__new_loan` RENAME TO `loan`;--> statement-breakpoint
CREATE INDEX `loan_book_id_idx` ON `loan` (`book_id`);--> statement-breakpoint
CREATE INDEX `loan_copy_id_idx` ON `loan` (`copy_id`);--> statement-breakpoint
CREATE INDEX `loan_contact_id_idx` ON `loan` (`contact_id`);--> statement-breakpoint
CREATE INDEX `loan_ended_on_idx` ON `loan` (`ended_on`);--> statement-breakpoint
CREATE UNIQUE INDEX `loan_active_copy_idx` ON `loan` (`copy_id`) WHERE "loan"."copy_id" is not null and "loan"."ended_on" is null;--> statement-breakpoint
CREATE TABLE `__new_reading_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`reading_id` text NOT NULL,
	`date` text NOT NULL,
	`page` integer,
	`time` integer,
	FOREIGN KEY (`reading_id`) REFERENCES `reading`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "reading_progress_unit_check" CHECK(("__new_reading_progress"."page" is null) <> ("__new_reading_progress"."time" is null)),
	CONSTRAINT "reading_progress_range_check" CHECK(("__new_reading_progress"."page" is null or "__new_reading_progress"."page" >= 0) and ("__new_reading_progress"."time" is null or "__new_reading_progress"."time" >= 0))
);
--> statement-breakpoint
INSERT INTO `__new_reading_progress`("id", "reading_id", "date", "page", "time") SELECT "id", "reading_id", "date", "page", "time" FROM `reading_progress`;--> statement-breakpoint
DROP TABLE `reading_progress`;--> statement-breakpoint
ALTER TABLE `__new_reading_progress` RENAME TO `reading_progress`;--> statement-breakpoint
CREATE INDEX `reading_progress_reading_id_idx` ON `reading_progress` (`reading_id`,`date`);