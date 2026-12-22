CREATE TABLE `dungeon_run` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`dungeon_id` text NOT NULL,
	`session_id` text NOT NULL,
	`status` text NOT NULL,
	`target` text NOT NULL,
	`measured` integer,
	`week_key` text NOT NULL,
	`started_at_utc` integer NOT NULL,
	`finished_at_utc` integer,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `dungeon_run_profile` ON `dungeon_run` (`profile_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `dungeon_run_session` ON `dungeon_run` (`session_id`);--> statement-breakpoint
CREATE TABLE `title` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`condition` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `unlocked_title` (
	`profile_id` text NOT NULL,
	`title_id` text NOT NULL,
	`unlocked_at_utc` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `title_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `profile` ADD `equipped_title_id` text;--> statement-breakpoint
ALTER TABLE `profile` ADD `emblem_pulse` integer DEFAULT false NOT NULL;