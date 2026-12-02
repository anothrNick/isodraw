package store

import (
	"context"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

// Usage: daily counts of how each workspace uses IsoDraw (see package usage).

// UsageRow is one day's counts for a workspace, surface, app and action.
type UsageRow struct {
	Day          string // YYYY-MM-DD
	OrgID        string // empty outside a workspace
	Surface      string
	App          string
	Action       string
	Requests     int
	ClientErrors int
	ServerErrors int
	TotalMS      int64
}

// AddUsage adds counts to the stored ones, in one round trip.
func (s *Store) AddUsage(ctx context.Context, rows []UsageRow) error {
	b := &pgx.Batch{}
	for _, r := range rows {
		b.Queue(`
			insert into usage_daily (day, org_id, surface, app, action, requests, client_errors, server_errors, total_ms)
			values ($1, nullif($2, '')::uuid, $3, $4, $5, $6, $7, $8, $9)
			on conflict (day, coalesce(org_id, '00000000-0000-0000-0000-000000000000'::uuid), surface, app, action) do update set
			  requests = usage_daily.requests + excluded.requests,
			  client_errors = usage_daily.client_errors + excluded.client_errors,
			  server_errors = usage_daily.server_errors + excluded.server_errors,
			  total_ms = usage_daily.total_ms + excluded.total_ms`,
			r.Day, r.OrgID, r.Surface, r.App, r.Action, r.Requests, r.ClientErrors, r.ServerErrors, r.TotalMS)
	}
	return s.db.SendBatch(ctx, b).Close()
}

// PruneUsage deletes the days before `before`.
func (s *Store) PruneUsage(ctx context.Context, before time.Time) error {
	_, err := s.db.Exec(ctx, `delete from usage_daily where day < $1`, before)
	return err
}

// UsageTotal is one line of a usage summary.
type UsageTotal struct {
	Label      string `json:"label"`
	Surface    string `json:"surface,omitempty"`
	Requests   int    `json:"requests"`
	Errors     int    `json:"errors"`   // client and server
	Failures   int    `json:"failures"` // server errors only
	AvgMS      int    `json:"avgMs"`
	Workspaces int    `json:"workspaces"` // how many used it
}

// UsageDay is one day's requests on one surface, for the chart.
type UsageDay struct {
	Day      string `json:"day"`
	Surface  string `json:"surface"`
	Requests int    `json:"requests"`
}

// UsageSummary is everything the admin usage page shows, for one workspace or all.
type UsageSummary struct {
	Days       int              `json:"days"`
	Daily      []UsageDay       `json:"daily"`
	Surfaces   []UsageTotal     `json:"surfaces"`
	Apps       []UsageTotal     `json:"apps"`
	Tools      []UsageTotal     `json:"tools"`
	Events     []UsageTotal     `json:"events"`
	Routes     []UsageTotal     `json:"routes"`
	Workspaces []UsageWorkspace `json:"workspaces,omitempty"` // busiest workspaces, across all only
}

// UsageWorkspace is one of the busiest workspaces.
type UsageWorkspace struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Requests int    `json:"requests"`
	AI       int    `json:"ai"` // requests from AI apps (MCP, hosted or local)
	Errors   int    `json:"errors"`
}

// Usage summarizes the last `days` days, for one workspace (orgID) or all ("").
func (s *Store) Usage(ctx context.Context, days int, orgID string) (UsageSummary, error) {
	out := UsageSummary{Days: days}
	since := time.Now().UTC().AddDate(0, 0, -(days - 1)).Format(time.DateOnly)
	where := `day >= $1::date and ($2 = '' or org_id = nullif($2, '')::uuid)`

	rows, err := s.db.Query(ctx, `select to_char(day, 'YYYY-MM-DD'), surface, sum(requests)::int from usage_daily
		where `+where+` and action not like 'tool:%' and action not like 'event:%'
		group by 1, 2 order by 1, 2`, since, orgID)
	if err != nil {
		return out, err
	}
	if out.Daily, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (UsageDay, error) {
		var d UsageDay
		return d, r.Scan(&d.Day, &d.Surface, &d.Requests)
	}); err != nil {
		return out, err
	}

	totals := func(label, filter, order string, limit int) ([]UsageTotal, error) {
		rows, err := s.db.Query(ctx, `select `+label+`, sum(requests)::int, sum(client_errors + server_errors)::int, sum(server_errors)::int,
			(sum(total_ms) / greatest(sum(requests), 1))::int, count(distinct org_id)::int
			from usage_daily where `+where+` and `+filter+`
			group by 1 order by `+order+` limit `+strconv.Itoa(limit), since, orgID)
		if err != nil {
			return nil, err
		}
		return pgx.CollectRows(rows, func(r pgx.CollectableRow) (UsageTotal, error) {
			var t UsageTotal
			return t, r.Scan(&t.Label, &t.Requests, &t.Errors, &t.Failures, &t.AvgMS, &t.Workspaces)
		})
	}
	requests := `action not like 'tool:%' and action not like 'event:%'`
	if out.Surfaces, err = totals("surface", requests, "2 desc", 10); err != nil {
		return out, err
	}
	if out.Apps, err = totals("app", requests+` and app <> ''`, "2 desc", 20); err != nil {
		return out, err
	}
	if out.Tools, err = totals("substr(action, 6)", `action like 'tool:%'`, "2 desc", 30); err != nil {
		return out, err
	}
	if out.Events, err = totals("substr(action, 7)", `action like 'event:%'`, "2 desc", 30); err != nil {
		return out, err
	}
	if out.Routes, err = totals("action", requests, "2 desc", 25); err != nil {
		return out, err
	}
	if orgID == "" {
		rows, err := s.db.Query(ctx, `select case when o.personal then 'Personal · ' || coalesce((select u2.email from memberships m join users u2 on u2.id = m.user_id
			  where m.org_id = o.id and m.role = 'owner' limit 1), '?') else o.name end, o.id::text,
			sum(u.requests)::int, coalesce(sum(u.requests) filter (where u.surface in ('mcp', 'mcp-local')), 0)::int,
			sum(u.client_errors + u.server_errors)::int
			from usage_daily u join orgs o on o.id = u.org_id
			where u.day >= $1::date and u.org_id is not null and `+requests+`
			group by o.id order by 3 desc limit 15`, since)
		if err != nil {
			return out, err
		}
		out.Workspaces, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (UsageWorkspace, error) {
			var w UsageWorkspace
			return w, r.Scan(&w.Name, &w.ID, &w.Requests, &w.AI, &w.Errors)
		})
		if err != nil {
			return out, err
		}
	}
	return out, nil
}
