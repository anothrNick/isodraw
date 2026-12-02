package httpapi

import (
	"net/http"
	"testing"
)

// A new account keeps how its owner found IsoDraw, from the sign-in that
// created it, and the admin counts show it. Later sign-ins don't change it.
func TestSignupSource(t *testing.T) {
	f, inbox := setupLocal(t)
	post := func(path, body string) map[string]any {
		t.Helper()
		res, out := f.do(req{method: "POST", path: path, body: body, header: map[string]string{"Origin": appOrigin}})
		expect(t, res, 200, out)
		return out
	}
	signUp := func(email, source string) map[string]any {
		post("/auth/signup", `{"email":"`+email+`","password":"correct horse 1","name":"A"}`)
		post("/auth/verify", `{"email":"`+email+`","code":"`+inbox.get(email, "verify")+`"}`)
		return post("/auth/signin", `{"email":"`+email+`","password":"correct horse 1"`+source+`}`)
	}

	res, out := f.do(req{method: "POST", path: "/oauth/register", body: `{"client_name":"Claude","redirect_uris":["https://claude.ai/api/mcp/auth_callback"],"token_endpoint_auth_method":"none"}`})
	expect(t, res, 201, out)
	client := out["client_id"].(string)

	signUp("hn@example.com", `,"source":{"referrer":"https://news.ycombinator.com/","landing":"/blog/introducing-isodraw/","firstSeen":"2026-11-30T10:00:00Z"}`)
	signUp("mcp@example.com", `,"source":{"referrer":"claude.ai","via":"mcp","clientId":"`+client+`"}`)
	signUp("direct@example.com", `,"source":{"landing":"/"}`)
	signUp("old@example.com", ``)

	// A second sign-in with a different source changes nothing.
	post("/auth/signin", `{"email":"hn@example.com","password":"correct horse 1","source":{"ref":"twitter"}}`)

	admin := sessionFrom(t, mustSignIn(t, f, "direct@example.com"))
	f.makeAdmin(admin)
	res, out = f.do(req{method: "GET", path: "/api/admin/signups?days=7", cookie: admin})
	expect(t, res, 200, out)
	got := map[string]float64{}
	for _, c := range out["channels"].([]any) {
		m := c.(map[string]any)
		got[m["label"].(string)] = m["count"].(float64)
	}
	want := map[string]float64{"Hacker News": 1, "AI app: Claude": 1, "Direct": 1, "Not recorded": 1}
	if out["total"].(float64) != 4 || len(got) != len(want) {
		t.Fatalf("signups: %v", out)
	}
	for k, v := range want {
		if got[k] != v {
			t.Fatalf("signups: %v", out)
		}
	}
	landings := out["landings"].([]any)
	if len(landings) != 2 {
		t.Fatalf("landings: %v", landings)
	}

	res, out = f.do(req{method: "GET", path: "/api/admin/users?q=hn@", cookie: admin})
	expect(t, res, 200, out)
	if u := out["users"].([]any)[0].(map[string]any); u["signupChannel"] != "Hacker News" {
		t.Fatalf("user: %v", u)
	}

	// Not for people who aren't platform admins.
	other := sessionFrom(t, mustSignIn(t, f, "old@example.com"))
	res, out = f.do(req{method: "GET", path: "/api/admin/signups", cookie: other})
	expect(t, res, 404, out)
}

func mustSignIn(t *testing.T, f *fixture, email string) *http.Response {
	t.Helper()
	res, out := f.do(req{method: "POST", path: "/auth/signin", body: `{"email":"` + email + `","password":"correct horse 1"}`, header: map[string]string{"Origin": appOrigin}})
	expect(t, res, 200, out)
	return res
}
