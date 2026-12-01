-- +goose Up

-- Set on accounts moved to a new identity provider (or user pool), whose
-- passwords couldn't come with them. Their next sign-in sends a reset code
-- and takes them to the reset page; a reset or a successful sign-in clears it.
alter table users add column password_reset_required boolean not null default false;

-- +goose Down
alter table users drop column password_reset_required;
