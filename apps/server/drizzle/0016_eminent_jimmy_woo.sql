PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_loan` (
	`id` text PRIMARY KEY NOT NULL,
	`direction` text NOT NULL,
	`book_id` text NOT NULL,
	`copy_id` text,
	`contact_id` text NOT NULL,
	`started_on` text NOT NULL,
	`ended_on` text,
	`due_on` text,
	`note` text,
	FOREIGN KEY (`book_id`) REFERENCES `book`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`copy_id`) REFERENCES `copy`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "loan_direction_check" CHECK("__new_loan"."direction" = 'lent' or "__new_loan"."copy_id" is null),
	CONSTRAINT "loan_direction_value_check" CHECK("__new_loan"."direction" in ('lent', 'borrowed')),
	CONSTRAINT "loan_dates_check" CHECK("__new_loan"."ended_on" is null or "__new_loan"."ended_on" >= "__new_loan"."started_on"),
	CONSTRAINT "loan_due_check" CHECK("__new_loan"."due_on" is null or "__new_loan"."due_on" >= "__new_loan"."started_on")
);
--> statement-breakpoint
INSERT INTO `__new_loan`("id", "direction", "book_id", "copy_id", "contact_id", "started_on", "ended_on", "due_on", "note") SELECT "id", "direction", "book_id", "copy_id", "contact_id", "started_on", "ended_on", NULL, "note" FROM `loan`;--> statement-breakpoint
DROP TABLE `loan`;--> statement-breakpoint
ALTER TABLE `__new_loan` RENAME TO `loan`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `loan_book_id_idx` ON `loan` (`book_id`);--> statement-breakpoint
CREATE INDEX `loan_copy_id_idx` ON `loan` (`copy_id`);--> statement-breakpoint
CREATE INDEX `loan_contact_id_idx` ON `loan` (`contact_id`);--> statement-breakpoint
CREATE INDEX `loan_ended_on_idx` ON `loan` (`ended_on`);--> statement-breakpoint
CREATE UNIQUE INDEX `loan_active_copy_idx` ON `loan` (`copy_id`) WHERE "loan"."copy_id" is not null and "loan"."ended_on" is null;