package auth

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/url"
	"regexp"
	"strings"
	"time"
)

// Source is how someone found IsoDraw, saved on their account when it's
// created. The browser keeps the first-visit part in its own storage (no
// cookie, nothing sent elsewhere) and sends it with the sign-in that creates
// the account; Via and ClientID say what they were doing at the time.
type Source struct {
	Ref         string `json:"ref,omitempty"`       // ?ref= on a link we shared
	UTMSource   string `json:"utmSource,omitempty"` // utm_source, utm_medium, utm_campaign
	UTMMedium   string `json:"utmMedium,omitempty"`
	UTMCampaign string `json:"utmCampaign,omitempty"`
	Referrer    string `json:"referrer,omitempty"`  // the other site's host, like news.ycombinator.com
	Landing     string `json:"landing,omitempty"`   // the first page they saw here, a path
	FirstSeen   string `json:"firstSeen,omitempty"` // when, RFC 3339
	Via         string `json:"via,omitempty"`       // "mcp", "cli" or "invite": what the sign-up was part of
	ClientID    string `json:"clientId,omitempty"`  // the AI app connecting, for via=mcp
	App         string `json:"app,omitempty"`       // that app's name, filled in here
}

const maxSourceField = 200

var (
	sourceTag = regexp.MustCompile(`[^a-z0-9._-]+`)
	hostName  = regexp.MustCompile(`^[a-z0-9.-]+$`)
)

// clean keeps only well-formed, short values. The browser is not trusted.
func (s Source) clean() Source {
	tag := func(v string) string {
		v = sourceTag.ReplaceAllString(strings.ToLower(strings.TrimSpace(v)), "-")
		return trim(strings.Trim(v, "-"))
	}
	out := Source{
		Ref:         tag(s.Ref),
		UTMSource:   tag(s.UTMSource),
		UTMMedium:   tag(s.UTMMedium),
		UTMCampaign: tag(s.UTMCampaign),
		ClientID:    trim(strings.TrimSpace(s.ClientID)),
	}
	ref := strings.ToLower(strings.TrimSpace(s.Referrer))
	if u, err := url.Parse(ref); err == nil && u.Host != "" {
		ref = u.Hostname()
	}
	ref = strings.TrimPrefix(ref, "www.")
	if hostName.MatchString(ref) && strings.Contains(ref, ".") {
		out.Referrer = trim(ref)
	}
	if p := strings.TrimSpace(s.Landing); strings.HasPrefix(p, "/") && !strings.HasPrefix(p, "//") {
		if i := strings.IndexAny(p, "?#"); i >= 0 {
			p = p[:i]
		}
		out.Landing = trim(p)
	}
	if t, err := time.Parse(time.RFC3339, strings.TrimSpace(s.FirstSeen)); err == nil && t.Before(time.Now().Add(time.Hour)) {
		out.FirstSeen = t.UTC().Format(time.RFC3339)
	}
	switch s.Via {
	case "mcp", "cli", "invite":
		out.Via = s.Via
	}
	if out.Via != "mcp" {
		out.ClientID = ""
	}
	return out
}

func trim(v string) string {
	if r := []rune(v); len(r) > maxSourceField {
		return string(r[:maxSourceField])
	}
	return v
}

// Channel is the short label signups are counted by: what they were doing
// when they signed up, then the tag on the link they followed, then the site
// they came from, else Direct.
func (s Source) Channel() string {
	switch s.Via {
	case "mcp":
		if s.App != "" {
			return "AI app: " + s.App
		}
		return "AI app"
	case "cli":
		return "CLI"
	case "invite":
		return "Invite"
	}
	if s.Ref != "" {
		return "ref: " + s.Ref
	}
	if s.UTMSource != "" {
		return "utm: " + s.UTMSource
	}
	if s.Referrer != "" {
		return referrerChannel(s.Referrer)
	}
	return "Direct"
}

func referrerChannel(host string) string {
	is := func(names ...string) bool {
		for _, n := range names {
			if host == n || strings.HasSuffix(host, "."+n) {
				return true
			}
		}
		return false
	}
	switch {
	case is("claude.ai", "claude.com", "anthropic.com"):
		return "Claude"
	case is("chatgpt.com", "openai.com", "perplexity.ai", "gemini.google.com"):
		return "AI chat"
	case is("news.ycombinator.com"):
		return "Hacker News"
	case is("reddit.com"):
		return "Reddit"
	case is("x.com", "twitter.com", "t.co"):
		return "X"
	case is("linkedin.com", "lnkd.in"):
		return "LinkedIn"
	case is("github.com"):
		return "GitHub"
	case is("bing.com", "duckduckgo.com", "search.yahoo.com", "ecosia.org", "search.brave.com", "kagi.com"),
		strings.HasPrefix(host, "google.") || strings.Contains(host, ".google."):
		return "Search"
	}
	return host
}

// recordSource saves where a new account came from, when the sign-in sent it. A failure is logged,
// never shown: the account and the session matter more than the count.
func (a *Auth) recordSource(ctx context.Context, userID string, src *Source) {
	if src == nil {
		return // nothing sent (the OIDC redirect, an older page): left unrecorded
	}
	s := src.clean()
	if s.Via == "mcp" && s.ClientID != "" {
		if c, err := a.store.OAuthClient(ctx, s.ClientID); err == nil {
			s.App = trim(c.Name)
		}
	}
	raw, err := json.Marshal(s)
	if err == nil {
		err = a.store.SetSignupSource(ctx, userID, s.Channel(), raw)
	}
	if err != nil {
		slog.Error("saving the signup source", "user", userID, "err", err)
	}
}
