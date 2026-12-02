// Package usage counts how workspaces use IsoDraw: API requests by surface
// (the editor, AI apps over MCP, the CLI, scripts), by AI app, and by action
// (the route pattern, an MCP tool, or a product event), per day.
//
// Counting is a map increment in memory. A Counter adds its counts to the
// database about once a minute (and when the server stops), so no request
// waits on a write. Nothing identifies a person: the finest grain is a
// workspace on a day.
package usage

import (
	"context"
	"log/slog"
	"sync"
	"time"
)

// Surfaces, from how a request signed in and the X-IsoDraw-Client header.
const (
	UI       = "ui"        // the editor, with the session cookie
	MCP      = "mcp"       // an AI app through the hosted MCP server
	MCPLocal = "mcp-local" // `isodraw mcp`, the local MCP server
	CLI      = "cli"       // the isodraw command line tool
	API      = "api"       // any other token: scripts, CI
)

// Record collects what one request was, as the layers that know fill it in:
// the request log, sign-in (surface, app), the router (action) and the
// handlers (workspace, events). It's carried in the request's context.
type Record struct {
	mu        sync.Mutex
	surface   string
	app       string
	action    string
	org       string
	tool      string
	firstStep bool
	events    []string
}

type ctxKey struct{}

// With returns ctx carrying a new Record.
func With(ctx context.Context) (context.Context, *Record) {
	r := &Record{}
	return context.WithValue(ctx, ctxKey{}, r), r
}

// From is the request's Record, or nil outside a counted request.
func From(ctx context.Context) *Record {
	r, _ := ctx.Value(ctxKey{}).(*Record)
	return r
}

// Classify sets who made the request: its surface, the AI app, the route
// pattern, the workspace when it's already known (a token's), and the MCP
// tool, counted once, on the tool call's first API request.
func (r *Record) Classify(surface, app, action, org, tool string, firstStep bool) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.surface, r.app, r.action, r.tool, r.firstStep = surface, app, action, tool, firstStep
	if org != "" {
		r.org = org
	}
}

// SetOrg records the workspace the request worked in, the first time it's known.
func SetOrg(ctx context.Context, orgID string) {
	if r := From(ctx); r != nil {
		r.mu.Lock()
		if r.org == "" {
			r.org = orgID
		}
		r.mu.Unlock()
	}
}

// Event counts a product event (diagram_created, app_connected…) with the request.
func Event(ctx context.Context, name string) {
	if r := From(ctx); r != nil {
		r.mu.Lock()
		r.events = append(r.events, name)
		r.mu.Unlock()
	}
}

// Fields are the record's parts for the request log line, when it was counted.
func (r *Record) Fields() []any {
	if r == nil {
		return nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.surface == "" {
		return nil
	}
	f := []any{"surface", r.surface, "route", r.action}
	if r.app != "" {
		f = append(f, "app", r.app)
	}
	if r.org != "" {
		f = append(f, "org", r.org)
	}
	if r.tool != "" {
		f = append(f, "tool", r.tool)
	}
	return f
}

// Key is one row of counts.
type Key struct {
	Day     string // YYYY-MM-DD, UTC
	OrgID   string // empty outside a workspace
	Surface string
	App     string
	Action  string
}

// Count is what's added to a row.
type Count struct {
	Requests     int
	ClientErrors int
	ServerErrors int
	TotalMS      int64
}

// Counter adds up counts in memory and hands them to Save.
type Counter struct {
	// Save adds counts to the stored ones. On an error they're kept and tried again.
	Save func(context.Context, map[Key]Count) error
	// Prune deletes days before the given one; called once a day. Optional.
	Prune func(context.Context, time.Time) error
	// Keep is how many days Prune keeps.
	Keep int

	mu     sync.Mutex
	counts map[Key]Count
	pruned string
}

// Add counts one finished request.
func (c *Counter) Add(r *Record, status int, elapsed time.Duration, now time.Time) {
	if c == nil || r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.surface == "" {
		return // not an API request that signed in
	}
	day := now.UTC().Format(time.DateOnly)
	n := Count{Requests: 1, TotalMS: elapsed.Milliseconds()}
	switch {
	case status >= 500:
		n.ServerErrors = 1
	case status >= 400:
		n.ClientErrors = 1
	}
	k := Key{Day: day, OrgID: r.org, Surface: r.surface, App: r.app}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.counts == nil {
		c.counts = map[Key]Count{}
	}
	add := func(action string, n Count) {
		k.Action = action
		c.counts[k] = c.counts[k].plus(n)
	}
	add(r.action, n)
	if r.tool != "" && r.firstStep {
		add("tool:"+r.tool, n)
	}
	for _, e := range r.events {
		add("event:"+e, Count{Requests: 1})
	}
}

func (a Count) plus(b Count) Count {
	return Count{a.Requests + b.Requests, a.ClientErrors + b.ClientErrors, a.ServerErrors + b.ServerErrors, a.TotalMS + b.TotalMS}
}

// Flush saves what's been counted since the last flush.
func (c *Counter) Flush(ctx context.Context) error {
	if c == nil || c.Save == nil {
		return nil
	}
	c.mu.Lock()
	batch := c.counts
	c.counts = nil
	c.mu.Unlock()
	if len(batch) == 0 {
		return nil
	}
	if err := c.Save(ctx, batch); err != nil {
		// Keep them for the next try.
		c.mu.Lock()
		if c.counts == nil {
			c.counts = map[Key]Count{}
		}
		for k, n := range batch {
			c.counts[k] = c.counts[k].plus(n)
		}
		c.mu.Unlock()
		return err
	}
	return nil
}

// Run flushes every interval until ctx ends, then once more, and prunes old days once a day.
func (c *Counter) Run(ctx context.Context, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			final, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			if err := c.Flush(final); err != nil {
				slog.Error("saving usage counts", "err", err)
			}
			cancel()
			return
		case now := <-t.C:
			if err := c.Flush(ctx); err != nil {
				slog.Error("saving usage counts", "err", err)
			}
			c.prune(ctx, now)
		}
	}
}

func (c *Counter) prune(ctx context.Context, now time.Time) {
	day := now.UTC().Format(time.DateOnly)
	if c.Prune == nil || c.Keep <= 0 || c.pruned == day {
		return
	}
	c.pruned = day
	if err := c.Prune(ctx, now.UTC().AddDate(0, 0, -c.Keep)); err != nil {
		slog.Error("pruning usage counts", "err", err)
	}
}
