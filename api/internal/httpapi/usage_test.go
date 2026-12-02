package httpapi

import (
	"net/http"
	"testing"
)

// Requests are counted by surface, AI app, route and workspace, MCP tool calls
// once each, and product events; the admin page reads them back.
func TestUsageCounts(t *testing.T) {
	f := setup(t)
	c, org := f.user("ops@example.com")
	f.makeAdmin(c)

	// From the editor: a diagram, then a read of it.
	res, out := f.do(req{method: "POST", path: "/api/orgs/" + org + "/diagrams", body: `{"title":"Shop"}`, cookie: c})
	expect(t, res, 201, out)
	id := out["id"].(string)
	res, out = f.do(req{method: "GET", path: "/api/diagrams/" + id, cookie: c})
	expect(t, res, 200, out)

	tok := f.token(c, org, "write")
	with := func(h map[string]string) map[string]string {
		h["Authorization"] = "Bearer " + tok
		return h
	}
	// An MCP tool call that makes two API calls, then one from the CLI, then a script.
	for step, path := range []string{"/api/me", "/api/diagrams/" + id} {
		res, out = f.do(req{method: "GET", path: path, header: with(map[string]string{
			"X-IsoDraw-Client": "mcp/0.1.0", "X-IsoDraw-Tool": "describe_diagram", "X-IsoDraw-Tool-Step": []string{"1", "2"}[step],
		})})
		expect(t, res, 200, out)
	}
	res, out = f.do(req{method: "GET", path: "/api/diagrams/" + id, header: with(map[string]string{"X-IsoDraw-Client": "cli/0.1.0"})})
	expect(t, res, 200, out)
	res, out = f.do(req{method: "GET", path: "/api/orgs/" + org + "/diagrams", header: with(map[string]string{})})
	expect(t, res, 200, out)
	// A bad tool name is dropped, not stored.
	res, out = f.do(req{method: "GET", path: "/api/me", header: with(map[string]string{"X-IsoDraw-Client": "mcp/0.1.0", "X-IsoDraw-Tool": "<script>"})})
	expect(t, res, 200, out)

	res, out = f.do(req{method: "GET", path: "/api/admin/usage?days=7", cookie: c})
	expect(t, res, 200, out)
	total := func(list string, label string) float64 {
		for _, x := range out[list].([]any) {
			m := x.(map[string]any)
			if m["label"] == label {
				return m["requests"].(float64)
			}
		}
		return 0
	}
	if total("surfaces", "mcp") != 3 || total("surfaces", "cli") != 1 || total("surfaces", "api") != 1 || total("surfaces", "ui") < 3 {
		t.Fatalf("surfaces: %v", out["surfaces"])
	}
	if total("tools", "describe_diagram") != 1 || len(out["tools"].([]any)) != 1 {
		t.Fatalf("tools: %v", out["tools"])
	}
	if total("events", "diagram_created") != 1 || total("events", "token_created") != 1 {
		t.Fatalf("events: %v", out["events"])
	}
	if total("routes", "GET /api/diagrams/{id}") != 3 {
		t.Fatalf("routes: %v", out["routes"])
	}
	ws := out["workspaces"].([]any)
	if len(ws) != 1 || ws[0].(map[string]any)["id"] != org || ws[0].(map[string]any)["ai"].(float64) != 3 {
		t.Fatalf("workspaces: %v", ws)
	}

	// One workspace's own summary; and not for non-admins.
	res, out = f.do(req{method: "GET", path: "/api/admin/orgs/" + org + "/usage", cookie: c})
	expect(t, res, 200, out)
	if len(out["surfaces"].([]any)) != 4 {
		t.Fatalf("workspace usage: %v", out["surfaces"])
	}
	other, _ := f.user("someone@example.com")
	res, out = f.do(req{method: "GET", path: "/api/admin/usage", cookie: other})
	expect(t, res, http.StatusNotFound, out)
}
