PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_reading` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`book_id` text NOT NULL,
	`status` text NOT NULL,
	`format` text,
	`started_on` text,
	`ended_on` text,
	`rating` integer,
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "reading_status_check" CHECK("__new_reading"."status" in ('want', 'reading', 'read', 'abandoned')),
	CONSTRAINT "reading_format_check" CHECK("__new_reading"."format" is null or "__new_reading"."format" in ('print', 'ebook', 'audiobook')),
	CONSTRAINT "reading_rating_check" CHECK("__new_reading"."rating" is null or "__new_reading"."rating" between 1 and 5)
);
--> statement-breakpoint
INSERT INTO `__new_reading`("id", "user_id", "book_id", "status", "started_on", "ended_on", "rating", "note", "created_at", "updated_at") SELECT "id", "user_id", "book_id", "status", "started_on", "ended_on", "rating", "note", "created_at", "updated_at" FROM `reading`;--> statement-breakpoint
DROP TABLE `reading`;--> statement-breakpoint
ALTER TABLE `__new_reading` RENAME TO `reading`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `reading_user_book_idx` ON `reading` (`user_id`,`book_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `reading_book_id_idx` ON `reading` (`book_id`);--> statement-breakpoint
ALTER TABLE `reading_progress` ADD `automatic` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `reading` SET `format` = 'audiobook' WHERE `status` = 'read' AND EXISTS (
  SELECT 1 FROM `reading_progress` WHERE `reading_id` = `reading`.`id` AND `time` IS NOT NULL
);--> statement-breakpoint
UPDATE `reading` SET `format` = (
  SELECT CASE WHEN count(DISTINCT `form`) = 1 THEN min(`form`) END FROM (
    SELECT `book_id`, 'print' AS `form` FROM `copy`
    UNION ALL
    SELECT `book_id`, CASE `format` WHEN 'audio' THEN 'audiobook' ELSE 'ebook' END FROM `book_file`
  ) WHERE `book_id` = `reading`.`book_id`
) WHERE `status` = 'read' AND `format` IS NULL;
