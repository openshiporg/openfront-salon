-- Client archive: owner/manager can hide a client from the client book and pickers.
-- Additive only; every existing client stays active.
ALTER TABLE "Client" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
