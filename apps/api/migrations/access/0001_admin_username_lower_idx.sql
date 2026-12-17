-- Índice único em lower(username) para garantir unicidade de login sem distinção de caixa (RN-A07).
-- Migration apenas aditiva: não altera dados existentes.
CREATE UNIQUE INDEX "admin_users_username_lower_unique" ON "access"."admin_users" (lower("username"));
