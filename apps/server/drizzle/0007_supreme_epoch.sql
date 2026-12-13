PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_reading_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`reading_id` text NOT NULL,
	`date` text NOT NULL,
	`page` integer,
	`time` integer,
	FOREIGN KEY (`reading_id`) REFERENCES `reading`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "reading_progress_unit_check" CHECK(("__new_reading_progress"."page" is null) <> ("__new_reading_progress"."time" is null))
);
--> statement-breakpoint
INSERT INTO `__new_reading_progress`("id", "reading_id", "date", "page") SELECT "id", "reading_id", "date", "page" FROM `reading_progress`;--> statement-breakpoint
DROP TABLE `reading_progress`;--> statement-breakpoint
ALTER TABLE `__new_reading_progress` RENAME TO `reading_progress`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `reading_progress_reading_id_idx` ON `reading_progress` (`reading_id`,`date`);--> statement-breakpoint
ALTER TABLE `book` ADD `duration` integer;