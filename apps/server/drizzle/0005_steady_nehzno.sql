ALTER TABLE `book` ADD `folded_title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `folded_sort_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `book` ADD `folded_search_text` text DEFAULT '' NOT NULL;