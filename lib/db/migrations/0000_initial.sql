CREATE TABLE `app_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `backup` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at_utc` integer NOT NULL,
	`reason` text NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bodyweight_log` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`measured_on` text NOT NULL,
	`weight_g` integer NOT NULL,
	`logged_at_utc` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bodyweight_profile_day` ON `bodyweight_log` (`profile_id`,`measured_on`);--> statement-breakpoint
CREATE TABLE `exercise` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text,
	`name` text NOT NULL,
	`pattern` text NOT NULL,
	`muscle_groups` text NOT NULL,
	`equipment` text NOT NULL,
	`load_mode` text NOT NULL,
	`unilateral` integer NOT NULL,
	`rankable` integer NOT NULL,
	`standard_id` text,
	`variant_of` text,
	`archived` integer DEFAULT false NOT NULL,
	`created_at_utc` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `exercise_profile` ON `exercise` (`profile_id`);--> statement-breakpoint
CREATE TABLE `mode_period` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`since` text NOT NULL,
	`mode` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mode_period_profile_since` ON `mode_period` (`profile_id`,`since`);--> statement-breakpoint
CREATE TABLE `personal_record` (
	`profile_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`metric` text NOT NULL,
	`value_num` text NOT NULL,
	`value_den` text NOT NULL,
	`set_id` text NOT NULL,
	`session_id` text NOT NULL,
	`civil_date` text NOT NULL,
	`load_g` integer,
	`reps` integer,
	`best_load_g` integer,
	PRIMARY KEY(`profile_id`, `exercise_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `planning_period` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`since` text NOT NULL,
	`weekdays` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `planning_period_profile_since` ON `planning_period` (`profile_id`,`since`);--> statement-breakpoint
CREATE TABLE `profile` (
	`id` text PRIMARY KEY NOT NULL,
	`pseudo` text NOT NULL,
	`unit` text NOT NULL,
	`time_zone` text NOT NULL,
	`created_on` text NOT NULL,
	`created_at_utc` integer NOT NULL,
	`updated_at_utc` integer NOT NULL,
	`sex` text,
	`birth_date` text,
	`height_mm` integer,
	`rest_timer_sec` integer DEFAULT 120 NOT NULL,
	`rest_timer_enabled` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `profile_equipment` (
	`profile_id` text NOT NULL,
	`equipment` text NOT NULL,
	PRIMARY KEY(`profile_id`, `equipment`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `rest_period` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `score_snapshot` (
	`profile_id` text NOT NULL,
	`civil_date` text NOT NULL,
	`bareme_version` text NOT NULL,
	`global_status` text NOT NULL,
	`raw_points` integer,
	`current_points` integer,
	`components` text NOT NULL,
	`movements` text NOT NULL,
	`tier` text,
	`seal_tier` text,
	`trial_target` text,
	PRIMARY KEY(`profile_id`, `civil_date`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`started_at_utc` integer NOT NULL,
	`finished_at_utc` integer,
	`civil_date` text NOT NULL,
	`time_zone` text NOT NULL,
	`bodyweight_g` integer,
	`status` text NOT NULL,
	`origin` text NOT NULL,
	`feeling` integer,
	`note` text,
	`current_exercise_id` text,
	`finish_key` text,
	`updated_at_utc` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_profile_date` ON `session` (`profile_id`,`civil_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `session_finish_key` ON `session` (`finish_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `session_one_in_progress` ON `session` (`profile_id`) WHERE status = 'inProgress';--> statement-breakpoint
CREATE TABLE `standard` (
	`id` text PRIMARY KEY NOT NULL,
	`bareme_version` text NOT NULL,
	`standard_key` text NOT NULL,
	`sex` text,
	`age_band` text,
	`tier` text NOT NULL,
	`bound_centi` integer NOT NULL,
	`points` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tracked_exercise` (
	`profile_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`profile_id`, `exercise_id`),
	FOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `workout_set` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`profile_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`load_g` integer,
	`reps` integer,
	`duration_sec` integer,
	`rpe` integer,
	`note` text,
	`logged_at_utc` integer NOT NULL,
	`updated_at_utc` integer NOT NULL,
	`verification` text DEFAULT 'declared' NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `set_session` ON `workout_set` (`session_id`);--> statement-breakpoint
CREATE INDEX `set_profile_exercise` ON `workout_set` (`profile_id`,`exercise_id`);