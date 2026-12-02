-- +goose Up

-- The AI app a token was issued to, when it came from connecting one (OAuth),
-- so usage can be counted per app. Tokens made on the tokens page or by
-- `isodraw login` have none. Earlier connections are matched by their name,
-- "<app> (connected <date>)".
alter table api_tokens add column oauth_client_id text references oauth_clients on delete set null;
update api_tokens t set oauth_client_id = (
  select c.id from oauth_clients c where t.name like c.name || ' (connected %' order by c.created_at limit 1
) where t.oauth_client_id is null;

-- How a workspace is used, counted per day: requests to the API by surface
-- (ui: the editor; mcp: AI apps; mcp-local: `isodraw mcp`; cli; api: scripts
-- and CI), the AI app for MCP, and the action: the route pattern (never ids),
-- "tool:<name>" for an MCP tool call, or "event:<name>" for a product event.
-- The API adds up counts in memory and adds them here about once a minute.
-- Requests outside any workspace (the signed-in user's own pages) have no org.
create table usage_daily (
  day           date not null,
  org_id        uuid references orgs on delete cascade,
  surface       text not null,
  app           text not null default '',
  action        text not null,
  requests      int not null default 0,
  client_errors int not null default 0,
  server_errors int not null default 0,
  total_ms      bigint not null default 0
);
create unique index usage_daily_key on usage_daily
  (day, coalesce(org_id, '00000000-0000-0000-0000-000000000000'::uuid), surface, app, action);
create index usage_daily_org on usage_daily (org_id, day);

-- +goose Down
drop table usage_daily;
alter table api_tokens drop column oauth_client_id;
