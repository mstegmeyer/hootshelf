ALTER TABLE `transcript` ADD `model` text;--> statement-breakpoint
-- The only speech model there was until now.
UPDATE `transcript` SET `model` = 'Cohere Transcribe 2.0' WHERE `in_browser` = 1;--> statement-breakpoint
ALTER TABLE `transcript` DROP COLUMN `in_browser`;
