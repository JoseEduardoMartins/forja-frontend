CREATE TABLE `body_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`weight_kg` real NOT NULL,
	`measured_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `environment_equipment` (
	`environment_id` text NOT NULL,
	`equipment_id` text NOT NULL,
	`user_id` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`available_loads_kg` text,
	`load_step_kg` real,
	`max_load_kg` real,
	`safety_confirmed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`environment_id`, `equipment_id`),
	FOREIGN KEY (`environment_id`) REFERENCES `training_environments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `equipment` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`is_improvised` integer DEFAULT false NOT NULL,
	`default_load_step_kg` real,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `equipment_slug_unique` ON `equipment` (`slug`);--> statement-breakpoint
CREATE TABLE `exercise_contraindications` (
	`exercise_id` text NOT NULL,
	`body_area` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`exercise_id`, `body_area`),
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `exercise_equipment` (
	`exercise_id` text NOT NULL,
	`option_group` integer NOT NULL,
	`equipment_id` text NOT NULL,
	`min_quantity` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`exercise_id`, `option_group`, `equipment_id`),
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `exercise_families` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exercise_families_slug_unique` ON `exercise_families` (`slug`);--> statement-breakpoint
CREATE TABLE `exercise_muscles` (
	`exercise_id` text NOT NULL,
	`muscle_group_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`exercise_id`, `muscle_group_id`),
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`muscle_group_id`) REFERENCES `muscle_groups`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text,
	`slug` text,
	`name` text NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`movement_pattern` text NOT NULL,
	`difficulty` integer NOT NULL,
	`impact` text NOT NULL,
	`is_compound` integer DEFAULT false NOT NULL,
	`is_unilateral` integer DEFAULT false NOT NULL,
	`tracks_reps` integer NOT NULL,
	`tracks_time` integer NOT NULL,
	`tracks_load` integer NOT NULL,
	`load_mode` text DEFAULT 'total' NOT NULL,
	`space_required` text DEFAULT 'small' NOT NULL,
	`prefers_mat` integer DEFAULT false NOT NULL,
	`family_id` text,
	`family_level` integer,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`family_id`) REFERENCES `exercise_families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "exercises_reps_or_time" CHECK("exercises"."tracks_reps" or "exercises"."tracks_time"),
	CONSTRAINT "exercises_load_mode" CHECK("exercises"."load_mode" in ('total', 'per_side', 'added', 'assisted'))
);
--> statement-breakpoint
CREATE TABLE `health_screenings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`answers` text NOT NULL,
	`needs_clearance` integer NOT NULL,
	`clearance_confirmed_at` text,
	`consent_version` text NOT NULL,
	`consented_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `local_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `muscle_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `muscle_groups_slug_unique` ON `muscle_groups` (`slug`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`name` text,
	`birth_date` text,
	`height_cm` real,
	`sex` text,
	`experience_level` text,
	`onboarding_completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `progression_suggestions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`workout_exercise_id` text NOT NULL,
	`session_exercise_id` text NOT NULL,
	`action` text NOT NULL,
	`variable` text,
	`current_value` real,
	`suggested_value` real,
	`suggested_exercise_id` text,
	`reason_code` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`algorithm_version` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`workout_exercise_id`) REFERENCES `workout_exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`session_exercise_id`) REFERENCES `session_exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`suggested_exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `progression_suggestions_session_exercise_id_unique` ON `progression_suggestions` (`session_exercise_id`);--> statement-breakpoint
CREATE TABLE `session_exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`workout_exercise_id` text,
	`exercise_name_snapshot` text NOT NULL,
	`position` integer NOT NULL,
	`prescription_snapshot` text NOT NULL,
	`effort` text,
	`had_pain` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`session_id`) REFERENCES `workout_sessions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`workout_exercise_id`) REFERENCES `workout_exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `session_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`session_exercise_id` text NOT NULL,
	`set_number` integer NOT NULL,
	`is_warmup` integer DEFAULT false NOT NULL,
	`reps` integer,
	`duration_s` integer,
	`load_kg` real,
	`completed_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`session_exercise_id`) REFERENCES `session_exercises`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_sets_non_negative" CHECK(coalesce("session_sets"."reps", 0) >= 0 and coalesce("session_sets"."duration_s", 0) >= 0 and coalesce("session_sets"."load_kg", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE `sync_cursors` (
	`table_name` text PRIMARY KEY NOT NULL,
	`after_updated_at` text,
	`after_key` text
);
--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`mutation_id` text PRIMARY KEY NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`operation` text NOT NULL,
	`payload` text NOT NULL,
	`created_at` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`status` text DEFAULT 'pending' NOT NULL,
	CONSTRAINT "sync_outbox_operation" CHECK("sync_outbox"."operation" in ('upsert', 'delete')),
	CONSTRAINT "sync_outbox_status" CHECK("sync_outbox"."status" in ('pending', 'blocked'))
);
--> statement-breakpoint
CREATE TABLE `training_environments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`space` text DEFAULT 'normal' NOT NULL,
	`allows_impact` integer DEFAULT true NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `training_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`goal` text NOT NULL,
	`days_per_week` integer NOT NULL,
	`session_minutes` integer NOT NULL,
	`training_style` text DEFAULT 'balanced' NOT NULL,
	`priority_muscle_ids` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `user_exercise_preferences` (
	`user_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`preference` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`user_id`, `exercise_id`),
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `user_limitations` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`body_area` text NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `workout_exercises` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`workout_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`position` integer NOT NULL,
	`sets` integer NOT NULL,
	`tracks_reps` integer NOT NULL,
	`tracks_time` integer NOT NULL,
	`tracks_load` integer NOT NULL,
	`load_mode` text,
	`reps_min` integer,
	`reps_max` integer,
	`duration_min_s` integer,
	`duration_max_s` integer,
	`target_load_kg` real,
	`rest_s` integer DEFAULT 60 NOT NULL,
	`notes` text,
	`is_locked` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercises`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "workout_exercises_sets" CHECK("workout_exercises"."sets" between 1 and 10),
	CONSTRAINT "workout_exercises_rest" CHECK("workout_exercises"."rest_s" between 0 and 1800),
	CONSTRAINT "workout_exercises_reps_or_time" CHECK("workout_exercises"."tracks_reps" or "workout_exercises"."tracks_time"),
	CONSTRAINT "workout_exercises_reps_range" CHECK(case when "workout_exercises"."tracks_reps"
        then "workout_exercises"."reps_min" is not null and "workout_exercises"."reps_max" is not null and "workout_exercises"."reps_min" >= 1
          and "workout_exercises"."reps_min" <= "workout_exercises"."reps_max" and "workout_exercises"."reps_max" <= 100
        else "workout_exercises"."reps_min" is null and "workout_exercises"."reps_max" is null end),
	CONSTRAINT "workout_exercises_duration_range" CHECK(case when "workout_exercises"."tracks_time"
        then "workout_exercises"."duration_min_s" is not null and "workout_exercises"."duration_max_s" is not null and "workout_exercises"."duration_min_s" >= 1
          and "workout_exercises"."duration_min_s" <= "workout_exercises"."duration_max_s" and "workout_exercises"."duration_max_s" <= 14400
        else "workout_exercises"."duration_min_s" is null and "workout_exercises"."duration_max_s" is null end),
	CONSTRAINT "workout_exercises_load" CHECK(case when "workout_exercises"."tracks_load"
        then "workout_exercises"."load_mode" is not null and "workout_exercises"."load_mode" in ('total', 'per_side', 'added', 'assisted')
          and ("workout_exercises"."target_load_kg" is null or "workout_exercises"."target_load_kg" between 0 and 1000)
        else "workout_exercises"."load_mode" is null and "workout_exercises"."target_load_kg" is null end)
);
--> statement-breakpoint
CREATE TABLE `workout_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`seed` text,
	`generator_version` text,
	`generation_input` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text
);
--> statement-breakpoint
CREATE TABLE `workout_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`workout_id` text,
	`environment_id` text,
	`environment_snapshot` text,
	`workout_name_snapshot` text NOT NULL,
	`status` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`workout_id`) REFERENCES `workouts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`environment_id`) REFERENCES `training_environments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `workouts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`estimated_minutes` integer,
	`environment_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`plan_id`) REFERENCES `workout_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`environment_id`) REFERENCES `training_environments`(`id`) ON UPDATE no action ON DELETE no action
);
