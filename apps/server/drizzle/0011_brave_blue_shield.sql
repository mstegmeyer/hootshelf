ALTER TABLE `reading_position` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Existing positions get revisions 1, 2, … in the order they were reached,
-- and the counter starts after the last of them.
UPDATE `reading_position` SET `revision` = (
	SELECT count(*) FROM `reading_position` AS `earlier`
	WHERE `earlier`.`reached_at` < `reading_position`.`reached_at`
		OR (`earlier`.`reached_at` = `reading_position`.`reached_at` AND `earlier`.`id` <= `reading_position`.`id`)
);--> statement-breakpoint
INSERT INTO `meta` (`key`, `value`)
	SELECT 'reading_position_revision', CAST(count(*) AS TEXT) FROM `reading_position`;--> statement-breakpoint
CREATE INDEX `reading_position_user_revision_idx` ON `reading_position` (`user_id`,`revision`);