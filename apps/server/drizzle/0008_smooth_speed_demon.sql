CREATE TABLE `audio_chapter` (
	`id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`position` integer NOT NULL,
	`title` text NOT NULL,
	`start` integer NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audio_chapter_file_position_idx` ON `audio_chapter` (`file_id`,`position`);--> statement-breakpoint
CREATE TABLE `audio_track` (
	`id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`position` integer NOT NULL,
	`path` text NOT NULL,
	`size` integer NOT NULL,
	`duration` integer NOT NULL,
	`sha256` text NOT NULL,
	`title` text NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audio_track_file_position_idx` ON `audio_track` (`file_id`,`position`);--> statement-breakpoint
CREATE INDEX `audio_track_sha256_idx` ON `audio_track` (`sha256`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_book_file` (
	`id` text PRIMARY KEY NOT NULL,
	`book_id` text NOT NULL,
	`format` text NOT NULL,
	`path` text NOT NULL,
	`size` integer NOT NULL,
	`sha256` text NOT NULL,
	`upload_sha256` text NOT NULL,
	`is_protected` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "book_file_format_check" CHECK("__new_book_file"."format" in ('epub', 'pdf', 'audio'))
);
--> statement-breakpoint
INSERT INTO `__new_book_file`("id", "book_id", "format", "path", "size", "sha256", "upload_sha256", "is_protected", "created_at", "created_by") SELECT "id", "book_id", "format", "path", "size", "sha256", "upload_sha256", "is_protected", "created_at", "created_by" FROM `book_file`;--> statement-breakpoint
DROP TABLE `book_file`;--> statement-breakpoint
ALTER TABLE `__new_book_file` RENAME TO `book_file`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `book_file_path_unique` ON `book_file` (`path`);--> statement-breakpoint
CREATE UNIQUE INDEX `book_file_book_format_idx` ON `book_file` (`book_id`,`format`);--> statement-breakpoint
CREATE INDEX `book_file_sha256_idx` ON `book_file` (`sha256`);--> statement-breakpoint
CREATE INDEX `book_file_upload_sha256_idx` ON `book_file` (`upload_sha256`);