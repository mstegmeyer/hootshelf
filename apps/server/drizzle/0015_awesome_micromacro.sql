CREATE TABLE `reading_goal` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`year` integer NOT NULL,
	`books` integer,
	`pages` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "reading_goal_year_check" CHECK("reading_goal"."year" between 0 and 9999),
	CONSTRAINT "reading_goal_target_check" CHECK("reading_goal"."books" is not null or "reading_goal"."pages" is not null),
	CONSTRAINT "reading_goal_range_check" CHECK(("reading_goal"."books" is null or "reading_goal"."books" > 0) and ("reading_goal"."pages" is null or "reading_goal"."pages" > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reading_goal_user_year_idx` ON `reading_goal` (`user_id`,`year`);