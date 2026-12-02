package usage

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestCounter(t *testing.T) {
	var saved []map[Key]Count
	fail := true
	c := &Counter{Save: func(_ context.Context, m map[Key]Count) error {
		if fail {
			return errors.New("db down")
		}
		saved = append(saved, m)
		return nil
	}}
	now := time.Date(2026, 12, 2, 23, 59, 0, 0, time.UTC)
	req := func(surface, org, tool string, first bool, status int, events ...string) {
		ctx, r := With(context.Background())
		r.Classify(surface, "Claude", "GET /api/diagrams/{id}", org, tool, first)
		for _, e := range events {
			Event(ctx, e)
		}
		c.Add(r, status, 40*time.Millisecond, now)
	}
	req(MCP, "o1", "describe_diagram", true, 200)
	req(MCP, "o1", "describe_diagram", false, 500)
	req(UI, "o1", "", false, 404, "diagram_created")
	c.Add(&Record{}, 200, time.Millisecond, now) // not signed in: not counted

	if err := c.Flush(context.Background()); err == nil {
		t.Fatal("expected the save to fail")
	}
	fail = false
	if err := c.Flush(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(saved) != 1 {
		t.Fatalf("saves: %d", len(saved))
	}
	m := saved[0]
	route := Key{"2026-12-02", "o1", MCP, "Claude", "GET /api/diagrams/{id}"}
	if got := m[route]; got != (Count{Requests: 2, ServerErrors: 1, TotalMS: 80}) {
		t.Fatalf("route: %+v", got)
	}
	tool := Key{"2026-12-02", "o1", MCP, "Claude", "tool:describe_diagram"}
	if got := m[tool]; got.Requests != 1 {
		t.Fatalf("a tool call counts once: %+v", got)
	}
	ev := Key{"2026-12-02", "o1", UI, "Claude", "event:diagram_created"}
	if got := m[ev]; got != (Count{Requests: 1}) {
		t.Fatalf("event: %+v", got)
	}
	if len(m) != 4 {
		t.Fatalf("rows: %v", m)
	}
	if err := c.Flush(context.Background()); err != nil || len(saved) != 1 {
		t.Fatal("an empty flush saves nothing")
	}
}

func TestSetOrgKeepsTheFirst(t *testing.T) {
	ctx, r := With(context.Background())
	r.Classify(CLI, "", "GET /api/me", "", "", false)
	SetOrg(ctx, "a")
	SetOrg(ctx, "b")
	if r.org != "a" {
		t.Fatal(r.org)
	}
	SetOrg(context.Background(), "c") // no record: nothing happens
}
