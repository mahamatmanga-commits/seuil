CREATE TABLE `quest` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`quest_key` text NOT NULL,
	`period_key` text NOT NULL,
	`civil_date` text NOT NULL,
	`slot` text NOT NULL,
	`template_id` text NOT NULL,
	`status` text NOT NULL,
	`generated_at_utc` integer NOT NULL,
	`payload` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `quest_profile_date` ON `quest` (`profile_id`,`civil_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `quest_one_active_per_slot` ON `quest` (`profile_id`,`period_key`,`slot`) WHERE status = 'active';--> statement-breakpoint
CREATE TABLE `quest_completion` (
	`quest_key` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`quest_id` text NOT NULL,
	`template_id` text NOT NULL,
	`slot` text NOT NULL,
	`period_key` text NOT NULL,
	`civil_date` text NOT NULL,
	`completed_at_utc` integer NOT NULL,
	`validation` text NOT NULL,
	`reward_xp` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
