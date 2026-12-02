package httpapi

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/anothrNick/isodraw/api/internal/auth"
	"github.com/anothrNick/isodraw/api/internal/store"
	"github.com/anothrNick/isodraw/api/internal/usage"
)

// usageDays is how long daily usage counts are kept: 13 months.
const usageDays = 400

func newUsageCounter(s *store.Store) *usage.Counter {
	return &usage.Counter{
		Save: func(ctx context.Context, counts map[usage.Key]usage.Count) error {
			rows := make([]store.UsageRow, 0, len(counts))
			for k, n := range counts {
				rows = append(rows, store.UsageRow{
					Day: k.Day, OrgID: k.OrgID, Surface: k.Surface, App: k.App, Action: k.Action,
					Requests: n.Requests, ClientErrors: n.ClientErrors, ServerErrors: n.ServerErrors, TotalMS: n.TotalMS,
				})
			}
			return s.AddUsage(ctx, rows)
		},
		Prune: s.PruneUsage,
		Keep:  usageDays,
	}
}

// classify labels a signed-in API request for usage counts: which surface it
// came from, the AI app, the route pattern it matched (so no ids), the token's
// workspace, and the MCP tool. Handlers add the workspace when it comes from
// the path or a diagram (roleIn), and product events.
func classify(api *http.ServeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, pattern := api.Handler(r)
		surface, app, org := usage.UI, "", ""
		if t := auth.Token(r.Context()); t != nil {
			org, app = t.OrgID, t.App
			client, _, _ := strings.Cut(r.Header.Get("X-IsoDraw-Client"), "/")
			switch client {
			case usage.MCP, usage.MCPLocal, usage.CLI:
				surface = client
			default:
				surface = usage.API
			}
		}
		tool, first := "", false
		if surface == usage.MCP || surface == usage.MCPLocal {
			tool = toolName(r.Header.Get("X-IsoDraw-Tool"))
			step, err := strconv.Atoi(r.Header.Get("X-IsoDraw-Tool-Step"))
			first = err != nil || step <= 1
		}
		usage.From(r.Context()).Classify(surface, app, pattern, org, tool, first)
		api.ServeHTTP(w, r)
	})
}

// toolName keeps a tool name short and plain: it comes from a header.
func toolName(v string) string {
	v = strings.TrimSpace(v)
	if len(v) > 40 {
		return ""
	}
	for _, c := range v {
		if !(c == '_' || c == '-' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9') {
			return ""
		}
	}
	return v
}

// usageWindow reads ?days= (7, 30 or 90; 30 by default).
func usageWindow(r *http.Request) int {
	switch r.URL.Query().Get("days") {
	case "7":
		return 7
	case "90":
		return 90
	}
	return 30
}

// adminUsage summarizes usage across every workspace. It saves what's been
// counted first, so the page is current.
func (s *Server) adminUsage(w http.ResponseWriter, r *http.Request) {
	s.flushUsage(r.Context())
	sum, err := s.store.Usage(r.Context(), usageWindow(r), "")
	if err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, sum)
}

// adminOrgUsage is the same for one workspace.
func (s *Server) adminOrgUsage(w http.ResponseWriter, r *http.Request) {
	w2, ok := s.adminOrgByPath(w, r)
	if !ok {
		return
	}
	s.flushUsage(r.Context())
	sum, err := s.store.Usage(r.Context(), usageWindow(r), w2.ID)
	if err != nil {
		internalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, sum)
}

func (s *Server) flushUsage(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := s.usage.Flush(ctx); err != nil {
		internalError(nopWriter{}, err) // logged; the page shows what was saved
	}
}
