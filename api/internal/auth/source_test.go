package auth

import "testing"

func TestSourceCleanAndChannel(t *testing.T) {
	s := Source{
		Ref:       " HN Launch! ",
		Referrer:  "https://www.News.YCombinator.com/item?id=1",
		Landing:   "/blog/introducing-isodraw/?utm_source=x#top",
		FirstSeen: "2026-11-30T10:00:00-05:00",
		Via:       "something",
		ClientID:  "client_1",
	}.clean()
	if s.Ref != "hn-launch" || s.Referrer != "news.ycombinator.com" || s.Landing != "/blog/introducing-isodraw/" ||
		s.FirstSeen != "2026-11-30T15:00:00Z" || s.Via != "" || s.ClientID != "" {
		t.Fatalf("clean: %+v", s)
	}
	if s.Channel() != "ref: hn-launch" {
		t.Fatal(s.Channel())
	}

	bad := Source{Referrer: "javascript:alert(1)", Landing: "//evil.example", FirstSeen: "2999-01-01T00:00:00Z"}.clean()
	if bad != (Source{}) || bad.Channel() != "Direct" {
		t.Fatalf("bad input kept: %+v", bad)
	}

	for in, want := range map[Source]string{
		{Via: "mcp", App: "Claude"}:     "AI app: Claude",
		{Via: "mcp"}:                    "AI app",
		{Via: "cli", Referrer: "x.com"}: "CLI",
		{Via: "invite"}:                 "Invite",
		{UTMSource: "newsletter"}:       "utm: newsletter",
		{Referrer: "claude.ai"}:         "Claude",
		{Referrer: "google.com"}:        "Search",
		{Referrer: "google.co.uk"}:      "Search",
		{Referrer: "old.reddit.com"}:    "Reddit",
		{Referrer: "t.co"}:              "X",
		{Referrer: "dev.to"}:            "dev.to",
		{Landing: "/docs/mcp/"}:         "Direct",
	} {
		if got := in.Channel(); got != want {
			t.Errorf("%+v: got %q, want %q", in, got, want)
		}
	}
}
