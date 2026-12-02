-- +goose Up

-- How someone found IsoDraw, saved once when their account is created: the
-- first-party note the browser kept from their first visit (referrer site,
-- campaign tags, landing page) and what they were doing when they signed up
-- (connecting an AI app, the CLI, an invite). The channel is a short label
-- worked out from it, for counting. Accounts from before this have neither.
alter table users add column signup_source jsonb;
alter table users add column signup_channel text;
create index users_created_at on users (created_at);

-- +goose Down
drop index users_created_at;
alter table users drop column signup_channel;
alter table users drop column signup_source;
