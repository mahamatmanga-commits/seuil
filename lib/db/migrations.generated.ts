// Fichier généré par scripts/bundle-migrations.mjs : ne pas modifier à la main.
export interface BundledMigration {
  readonly tag: string;
  readonly hash: string;
  readonly statements: readonly string[];
}

export const MIGRATIONS: readonly BundledMigration[] = [
  {
    "tag": "0000_initial",
    "hash": "39adb5a7239e9d0cfc6aad7c23c3cff1233b2b42ab17cf2a3fedb69fba3bf750",
    "statements": [
      "CREATE TABLE `app_meta` (\n\t`key` text PRIMARY KEY NOT NULL,\n\t`value` text NOT NULL\n);",
      "CREATE TABLE `backup` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`created_at_utc` integer NOT NULL,\n\t`reason` text NOT NULL,\n\t`payload` text NOT NULL\n);",
      "CREATE TABLE `bodyweight_log` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`measured_on` text NOT NULL,\n\t`weight_g` integer NOT NULL,\n\t`logged_at_utc` integer NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `bodyweight_profile_day` ON `bodyweight_log` (`profile_id`,`measured_on`);",
      "CREATE TABLE `exercise` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text,\n\t`name` text NOT NULL,\n\t`pattern` text NOT NULL,\n\t`muscle_groups` text NOT NULL,\n\t`equipment` text NOT NULL,\n\t`load_mode` text NOT NULL,\n\t`unilateral` integer NOT NULL,\n\t`rankable` integer NOT NULL,\n\t`standard_id` text,\n\t`variant_of` text,\n\t`archived` integer DEFAULT false NOT NULL,\n\t`created_at_utc` integer NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `exercise_profile` ON `exercise` (`profile_id`);",
      "CREATE TABLE `mode_period` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`since` text NOT NULL,\n\t`mode` text NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `mode_period_profile_since` ON `mode_period` (`profile_id`,`since`);",
      "CREATE TABLE `personal_record` (\n\t`profile_id` text NOT NULL,\n\t`exercise_id` text NOT NULL,\n\t`metric` text NOT NULL,\n\t`value_num` text NOT NULL,\n\t`value_den` text NOT NULL,\n\t`set_id` text NOT NULL,\n\t`session_id` text NOT NULL,\n\t`civil_date` text NOT NULL,\n\t`load_g` integer,\n\t`reps` integer,\n\t`best_load_g` integer,\n\tPRIMARY KEY(`profile_id`, `exercise_id`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE TABLE `planning_period` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`since` text NOT NULL,\n\t`weekdays` text NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE UNIQUE INDEX `planning_period_profile_since` ON `planning_period` (`profile_id`,`since`);",
      "CREATE TABLE `profile` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`pseudo` text NOT NULL,\n\t`unit` text NOT NULL,\n\t`time_zone` text NOT NULL,\n\t`created_on` text NOT NULL,\n\t`created_at_utc` integer NOT NULL,\n\t`updated_at_utc` integer NOT NULL,\n\t`sex` text,\n\t`birth_date` text,\n\t`height_mm` integer,\n\t`rest_timer_sec` integer DEFAULT 120 NOT NULL,\n\t`rest_timer_enabled` integer DEFAULT true NOT NULL\n);",
      "CREATE TABLE `profile_equipment` (\n\t`profile_id` text NOT NULL,\n\t`equipment` text NOT NULL,\n\tPRIMARY KEY(`profile_id`, `equipment`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE TABLE `rest_period` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`from_date` text NOT NULL,\n\t`to_date` text,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE TABLE `score_snapshot` (\n\t`profile_id` text NOT NULL,\n\t`civil_date` text NOT NULL,\n\t`bareme_version` text NOT NULL,\n\t`global_status` text NOT NULL,\n\t`raw_points` integer,\n\t`current_points` integer,\n\t`components` text NOT NULL,\n\t`movements` text NOT NULL,\n\t`tier` text,\n\t`seal_tier` text,\n\t`trial_target` text,\n\tPRIMARY KEY(`profile_id`, `civil_date`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE TABLE `session` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`started_at_utc` integer NOT NULL,\n\t`finished_at_utc` integer,\n\t`civil_date` text NOT NULL,\n\t`time_zone` text NOT NULL,\n\t`bodyweight_g` integer,\n\t`status` text NOT NULL,\n\t`origin` text NOT NULL,\n\t`feeling` integer,\n\t`note` text,\n\t`current_exercise_id` text,\n\t`finish_key` text,\n\t`updated_at_utc` integer NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `session_profile_date` ON `session` (`profile_id`,`civil_date`);",
      "CREATE UNIQUE INDEX `session_finish_key` ON `session` (`finish_key`);",
      "CREATE UNIQUE INDEX `session_one_in_progress` ON `session` (`profile_id`) WHERE status = 'inProgress';",
      "CREATE TABLE `standard` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`bareme_version` text NOT NULL,\n\t`standard_key` text NOT NULL,\n\t`sex` text,\n\t`age_band` text,\n\t`tier` text NOT NULL,\n\t`bound_centi` integer NOT NULL,\n\t`points` integer NOT NULL\n);",
      "CREATE TABLE `tracked_exercise` (\n\t`profile_id` text NOT NULL,\n\t`exercise_id` text NOT NULL,\n\t`position` integer NOT NULL,\n\tPRIMARY KEY(`profile_id`, `exercise_id`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE TABLE `workout_set` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`session_id` text NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`exercise_id` text NOT NULL,\n\t`position` integer NOT NULL,\n\t`kind` text NOT NULL,\n\t`load_g` integer,\n\t`reps` integer,\n\t`duration_sec` integer,\n\t`rpe` integer,\n\t`note` text,\n\t`logged_at_utc` integer NOT NULL,\n\t`updated_at_utc` integer NOT NULL,\n\t`verification` text DEFAULT 'declared' NOT NULL,\n\tFOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `set_session` ON `workout_set` (`session_id`);",
      "CREATE INDEX `set_profile_exercise` ON `workout_set` (`profile_id`,`exercise_id`);"
    ]
  },
  {
    "tag": "0001_seen_event",
    "hash": "0d843eab3c582ea78a9014b3afae4f342484b6ca7feb5f2fd4cf719532a80193",
    "statements": [
      "CREATE TABLE `seen_event` (\n\t`profile_id` text NOT NULL,\n\t`event_id` text NOT NULL,\n\t`seen_at_utc` integer NOT NULL,\n\tPRIMARY KEY(`profile_id`, `event_id`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);"
    ]
  },
  {
    "tag": "0002_quests",
    "hash": "6117cb8db29a1575e8a6ea7d54475fa5c52a5c6c97354180e9a4c16d47680022",
    "statements": [
      "CREATE TABLE `quest` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`quest_key` text NOT NULL,\n\t`period_key` text NOT NULL,\n\t`civil_date` text NOT NULL,\n\t`slot` text NOT NULL,\n\t`template_id` text NOT NULL,\n\t`status` text NOT NULL,\n\t`generated_at_utc` integer NOT NULL,\n\t`payload` text NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `quest_profile_date` ON `quest` (`profile_id`,`civil_date`);",
      "CREATE UNIQUE INDEX `quest_one_active_per_slot` ON `quest` (`profile_id`,`period_key`,`slot`) WHERE status = 'active';",
      "CREATE TABLE `quest_completion` (\n\t`quest_key` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`quest_id` text NOT NULL,\n\t`template_id` text NOT NULL,\n\t`slot` text NOT NULL,\n\t`period_key` text NOT NULL,\n\t`civil_date` text NOT NULL,\n\t`completed_at_utc` integer NOT NULL,\n\t`validation` text NOT NULL,\n\t`reward_xp` integer NOT NULL,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);"
    ]
  },
  {
    "tag": "0003_dungeons_titles",
    "hash": "a874676a697d2f71f41f6ba5c96d36891b7169b4b4bf93b4fc47b4554d7ae946",
    "statements": [
      "CREATE TABLE `dungeon_run` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`profile_id` text NOT NULL,\n\t`dungeon_id` text NOT NULL,\n\t`session_id` text NOT NULL,\n\t`status` text NOT NULL,\n\t`target` text NOT NULL,\n\t`measured` integer,\n\t`week_key` text NOT NULL,\n\t`started_at_utc` integer NOT NULL,\n\t`finished_at_utc` integer,\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade,\n\tFOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "CREATE INDEX `dungeon_run_profile` ON `dungeon_run` (`profile_id`);",
      "CREATE UNIQUE INDEX `dungeon_run_session` ON `dungeon_run` (`session_id`);",
      "CREATE TABLE `title` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`name` text NOT NULL,\n\t`description` text NOT NULL,\n\t`condition` text NOT NULL\n);",
      "CREATE TABLE `unlocked_title` (\n\t`profile_id` text NOT NULL,\n\t`title_id` text NOT NULL,\n\t`unlocked_at_utc` integer NOT NULL,\n\tPRIMARY KEY(`profile_id`, `title_id`),\n\tFOREIGN KEY (`profile_id`) REFERENCES `profile`(`id`) ON UPDATE no action ON DELETE cascade\n);",
      "ALTER TABLE `profile` ADD `equipped_title_id` text;",
      "ALTER TABLE `profile` ADD `emblem_pulse` integer DEFAULT false NOT NULL;"
    ]
  }
];
