-- O SQLite só acrescenta coluna obrigatória com valor padrão: o mesmo texto genérico do servidor.
ALTER TABLE `progression_suggestions` ADD `message` text DEFAULT 'Sugestão criada antes de o motivo ser guardado.' NOT NULL;--> statement-breakpoint
CREATE INDEX `workout_sessions_user_started` ON `workout_sessions` (`user_id`,`started_at`,`id`);
