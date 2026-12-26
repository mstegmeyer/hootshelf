CREATE TABLE `transcript` (
	`id` integer PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `book_file`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transcript_file_id_unique` ON `transcript` (`file_id`);--> statement-breakpoint
CREATE TABLE `transcript_line` (
	`id` integer PRIMARY KEY NOT NULL,
	`start` integer NOT NULL,
	`end` integer NOT NULL,
	`text` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transcript_word` (
	`word` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE VIRTUAL TABLE `transcript_index` USING fts5(file, text, content='', contentless_delete=1, tokenize='ascii');
