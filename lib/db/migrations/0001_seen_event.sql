CREATE TABLE `seen_event` (
	`profile_id` text NOT NULL,
	`event_id` text NOT NULL,
	`seen_at_utc` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `event_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
