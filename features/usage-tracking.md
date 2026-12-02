# Usage tracking: requests by surface (UI, MCP, CLI, API)

**Decided (2 December 2026):** daily rollups in Postgres plus the richer log line (option A), counted **per workspace only**, no user column, kept 13 months. Built as described below, with `user_id` left out of `usage_daily`; "active people by surface" is out until we decide to count per user.

**Goal:** know how IsoDraw is used, not who did what when. Questions to answer:

- How much use comes from the editor vs AI apps (MCP) vs the CLI vs scripts and CI (raw API)?
- Which AI apps (Claude, ChatGPT, Cursor…) and which MCP tools get used, and how often they fail?
- Who is active, on which surface, by day and week? Which workspaces lean on MCP?
- Is anything slow or erroring for one surface?

**Not a goal:** an audit trail of every request, or anything per IP or per diagram content.

## Where it stands now

- Every API request is logged by `logRequests` (`api/internal/httpapi/server.go`): method, path, status, time. Only in Fly's logs, which are short-lived, and with no user, surface or route pattern.
- The API can already tell sessions (the editor) from bearer tokens (CLI, MCP, scripts). It can't tell those three apart.
- `/mcp` runs as a Cloudflare Pages Function (`web/functions/mcp.ts`, from `packages/cli/src/mcpHttp.ts`). Each tool call becomes one or more API calls with the token the AI app got through OAuth.
- `api_tokens.last_used_at` is the only usage record today.

## 1. Tell the surfaces apart

Classify every API request when it comes in:

| Surface | How we know |
|---|---|
| `ui` | Signed in with the session cookie |
| `mcp` | A token, and the `X-IsoDraw-Client: mcp/<version>` header the MCP server adds |
| `cli` | A token, and `X-IsoDraw-Client: cli/<version>` from the CLI |
| `api` | A token with no client header: scripts, CI, anything hand-rolled |

Two more headers from the MCP server, for counting:

- `X-IsoDraw-Tool: apply_changes`: the tool that made the call, so one tool call that makes three API calls counts once as a tool call.
- The AI app comes from the token, not a header. **Change:** add `api_tokens.oauth_client_id`, set when an OAuth code is exchanged, so a token knows it belongs to "Claude" or "ChatGPT". Tokens made from the tokens page or `isodraw login` leave it empty.

Headers can be faked by someone with a token. That's fine: they only label their own usage.

## 2. What to count

For each request, after it finishes:

- **day** (UTC), **user**, **workspace** (when the route has one)
- **surface**, and the **app** (the OAuth client name) for MCP
- **action**: the route pattern Go's router matched (`r.Pattern`, like `PUT /api/orgs/{org}/diagrams/{id}`), so ids never get in. For MCP, the tool name instead.
- **count**, **errors** (4xx and 5xx counted apart), **total ms**

Plus a short list of **product events**, worth counting by name even though they're also requests: diagram created, Terraform imported, preview link made, presentation started, connection approved. These are what a pricing or roadmap decision actually needs.

## 3. Where to keep it: the choice

### A. Daily rollups in Postgres (recommended)

The API keeps counters in memory, keyed by (day, user, workspace, surface, app, action), and every minute adds them to one table with an upsert:

```sql
create table usage_daily (
  day        date not null,
  user_id    uuid not null references users on delete cascade,
  org_id     uuid references orgs on delete cascade,
  surface    text not null,          -- ui, mcp, cli, api
  app        text not null default '', -- Claude, ChatGPT… for mcp
  action     text not null,          -- route pattern or tool name or event
  requests   int not null default 0,
  client_errors int not null default 0,
  server_errors int not null default 0,
  total_ms   bigint not null default 0,
  primary key (day, user_id, org_id, surface, app, action)
);
```

- **Size:** one row per person × action × day they used it. 1,000 daily users × ~30 actions is ~30k rows a day; with 13 months kept, about 12M small rows. Far less at today's scale. Old days can later be rolled into monthly rows.
- **Cost on requests:** a map increment under a mutex. No database write per request.
- **Losing data:** a crash loses up to a minute of counts. Shutdown flushes. Two machines just both add to the same rows.
- **Privacy:** no IPs, no raw events, no content. Deleting a user deletes their rows. Fits the privacy policy's first-party stance with one added line.
- **Reading it:** plain SQL, and an admin "Usage" page.

### B. Structured logs shipped elsewhere

Add user, surface, app and action to the existing request log line, and ship Fly's logs to a log service (Grafana Cloud, Axiom, Better Stack) to query and chart there.

- No schema, nothing in the app's database, richer ad-hoc queries, per-request detail.
- A new processor to add to the privacy policy, a monthly bill as volume grows, and the numbers live outside the admin page.
- Good for debugging. Weak for "show me MCP use per workspace" next to everything else in admin.

### C. A raw events table

One row per request. The most flexible, and the largest by far (every autosave is a row). Not needed for these questions. Option A answers them at a fraction of the size.

**Recommendation:** A for usage numbers, and add the same fields to the log line (part of B, without shipping) so `fly logs` is more useful when debugging. Shipping logs can come later and is independent.

## 4. What admin shows

A **Usage** page, over 7, 30 or 90 days:

- **Requests by surface** over time: UI, MCP, CLI, API.
- **Active people by surface**: daily and weekly counts. "Used MCP this week" is the number that matters for the directory listing.
- **AI apps**: requests and people per app.
- **MCP tools**: calls, error rate and typical time per tool. A tool that fails often points to a guide or schema fix.
- **Product events**: counts by day.
- **Slow or failing routes**: errors and average time per action.

And on existing pages:

- **User page:** their surfaces and top actions in the last 30 days.
- **Workspace page:** same, for the workspace.
- **Tokens page** (for the person): request counts next to "last used".

## 5. Steps

1. **Headers:** the CLI client and the MCP server send `X-IsoDraw-Client`; MCP tools also send `X-IsoDraw-Tool`. Ship this first: it's harmless on its own.
2. **Token app:** migration adding `api_tokens.oauth_client_id`; set it on the OAuth code exchange.
3. **Counter:** a `usage` package in the API with the in-memory counters, a one-minute flush, flush on shutdown, and the middleware that classifies each request. Product events go through the same counter.
4. **Migration and retention:** `usage_daily`, and a daily job that deletes days older than 13 months.
5. **Admin:** the Usage page and the per-user and per-workspace sections.
6. **Privacy policy:** one line on first-party usage counts and how long they're kept.

## To decide

- **A, B, or A plus the richer log line?** (Recommended: A plus the log line.)
- **Per user, or per workspace only?** Per user answers "who's active" and costs a little more storage. Per workspace only is more private but can't count active people.
- **How long to keep daily rows?** 13 months gives a year-over-year view.
- **Should people see their own usage?** For example on the tokens page or a workspace's plan page. Useful if paid plans ever have usage limits.
