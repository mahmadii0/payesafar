//go:build integration

package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"payesafar/internal/database"
	"payesafar/internal/middleware"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type testApp struct {
	r *gin.Engine
}

func newTestApp(t *testing.T) *testApp {
	t.Helper()
	gin.SetMode(gin.TestMode)
	db, err := gorm.Open(sqlite.Open("file::memory:?cache=shared"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if err := database.AutoMigrate(db); err != nil {
		t.Fatal(err)
	}
	return &testApp{r: NewRouter(db, middleware.NewSessionManager(false))}
}

func (a *testApp) req(t *testing.T, method, path string, body any, cookies ...*http.Cookie) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	var b bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&b).Encode(body); err != nil {
			t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, path, &b)
	req.Header.Set("Content-Type", "application/json")
	for _, c := range cookies {
		req.AddCookie(c)
	}
	w := httptest.NewRecorder()
	a.r.ServeHTTP(w, req)
	var out map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w, out
}

func sessionCookie(t *testing.T, w *httptest.ResponseRecorder) *http.Cookie {
	t.Helper()
	for _, c := range w.Result().Cookies() {
		if c.Name == middleware.CookieName {
			return c
		}
	}
	t.Fatalf("missing session cookie in %v", w.Result().Cookies())
	return nil
}

func register(t *testing.T, a *testApp, suffix string) *http.Cookie {
	t.Helper()
	w, _ := a.req(t, "POST", "/api/auth/register", map[string]any{"name": "User " + suffix, "email": suffix + "@example.edu", "password": "password123", "phone": "555-" + suffix})
	if w.Code != http.StatusCreated {
		t.Fatalf("register status %d: %s", w.Code, w.Body.String())
	}
	return sessionCookie(t, w)
}

func prefs(t *testing.T, a *testApp, c *http.Cookie) {
	t.Helper()
	w, _ := a.req(t, "PUT", "/api/me/preferences", map[string]any{"audio": "music", "talk_level": 2, "smokes": false, "accepts_smoking": false, "punctuality": 2, "travel_style": "flexible"}, c)
	if w.Code != http.StatusOK {
		t.Fatalf("prefs status %d: %s", w.Code, w.Body.String())
	}
}

func createTrip(t *testing.T, a *testApp, c *http.Cookie, companions int) float64 {
	t.Helper()
	w, out := a.req(t, "POST", "/api/trips", map[string]any{"type": "inter_city", "role": "driver", "destination_city": "Tehran", "departure_at": time.Now().UTC().Add(24 * time.Hour).Format(time.RFC3339), "max_companions": companions, "notes": "bring student card"}, c)
	if w.Code != http.StatusCreated {
		t.Fatalf("trip status %d: %s", w.Code, w.Body.String())
	}
	return out["data"].(map[string]any)["id"].(float64)
}

func requestJoin(t *testing.T, a *testApp, c *http.Cookie, tripID float64) float64 {
	t.Helper()
	w, out := a.req(t, "POST", fmt.Sprintf("/api/trips/%.0f/requests", tripID), map[string]any{"message": "Can I join?"}, c)
	if w.Code != http.StatusCreated {
		t.Fatalf("request status %d: %s", w.Code, w.Body.String())
	}
	return out["data"].(map[string]any)["id"].(float64)
}

func TestAuthRegisterLoginAndUnauthenticatedAccess(t *testing.T) {
	a := newTestApp(t)
	w, _ := a.req(t, "GET", "/api/me", nil)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", w.Code)
	}
	register(t, a, "alice")
	w, _ = a.req(t, "POST", "/api/auth/login", map[string]any{"email": "alice@example.edu", "password": "password123"})
	if w.Code != http.StatusOK {
		t.Fatalf("login status %d: %s", w.Code, w.Body.String())
	}
}

func TestInvalidTripDataAndPastDeparture(t *testing.T) {
	a := newTestApp(t)
	c := register(t, a, "owner1")
	w, _ := a.req(t, "POST", "/api/trips", map[string]any{"type": "inter_city", "role": "driver", "departure_at": time.Now().UTC().Add(time.Hour).Format(time.RFC3339), "max_companions": 1}, c)
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected invalid destination 422, got %d", w.Code)
	}
	w, _ = a.req(t, "POST", "/api/trips", map[string]any{"type": "intra_city", "role": "driver", "destination_text": "Mall", "departure_at": time.Now().UTC().Add(-time.Hour).Format(time.RFC3339), "max_companions": 1}, c)
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected past 422, got %d", w.Code)
	}
}

func TestTripFilteringActiveFutureOnly(t *testing.T) {
	a := newTestApp(t)
	c := register(t, a, "owner2")
	_ = createTrip(t, a, c, 2)
	w, out := a.req(t, "GET", "/api/trips?type=inter_city&destination=Teh", nil, c)
	if w.Code != http.StatusOK {
		t.Fatalf("list status %d", w.Code)
	}
	items := out["data"].(map[string]any)["items"].([]any)
	if len(items) != 1 {
		t.Fatalf("expected 1 active future trip, got %d", len(items))
	}
	if strings.Contains(w.Body.String(), "555-owner2") {
		t.Fatal("phone leaked in trip list")
	}
}

func TestDuplicateOwnTripAndRequestAuthorization(t *testing.T) {
	a := newTestApp(t)
	owner := register(t, a, "owner3")
	requester := register(t, a, "bob3")
	prefs(t, a, requester)
	tripID := createTrip(t, a, owner, 1)
	w, _ := a.req(t, "POST", fmt.Sprintf("/api/trips/%.0f/requests", tripID), map[string]any{"message": "own"}, owner)
	if w.Code != http.StatusUnprocessableEntity && w.Code != http.StatusConflict {
		t.Fatalf("expected own/preference error, got %d", w.Code)
	}
	reqID := requestJoin(t, a, requester, tripID)
	w, _ = a.req(t, "POST", fmt.Sprintf("/api/trips/%.0f/requests", tripID), map[string]any{"message": "again"}, requester)
	if w.Code != http.StatusConflict {
		t.Fatalf("expected duplicate 409, got %d", w.Code)
	}
	w, _ = a.req(t, "GET", fmt.Sprintf("/api/trips/%.0f/requests", tripID), nil, requester)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected requester forbidden on owner list, got %d", w.Code)
	}
	w, _ = a.req(t, "PATCH", fmt.Sprintf("/api/requests/%.0f", reqID), map[string]any{"status": "accepted"}, requester)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected decide forbidden, got %d", w.Code)
	}
}

func TestContactPrivacyBeforeAndAfterAcceptanceAndCapacity(t *testing.T) {
	a := newTestApp(t)
	owner := register(t, a, "owner4")
	r1 := register(t, a, "r1")
	r2 := register(t, a, "r2")
	prefs(t, a, r1)
	prefs(t, a, r2)
	tripID := createTrip(t, a, owner, 1)
	req1 := requestJoin(t, a, r1, tripID)
	req2 := requestJoin(t, a, r2, tripID)
	w, _ := a.req(t, "GET", fmt.Sprintf("/api/requests/%.0f/contact", req1), nil, r1)
	if w.Code != http.StatusForbidden {
		t.Fatalf("contact before accept should be 403, got %d", w.Code)
	}
	w, _ = a.req(t, "PATCH", fmt.Sprintf("/api/requests/%.0f", req1), map[string]any{"status": "accepted"}, owner)
	if w.Code != http.StatusOK {
		t.Fatalf("accept status %d: %s", w.Code, w.Body.String())
	}
	w, _ = a.req(t, "PATCH", fmt.Sprintf("/api/requests/%.0f", req2), map[string]any{"status": "accepted"}, owner)
	if w.Code != http.StatusConflict {
		t.Fatalf("expected capacity conflict, got %d: %s", w.Code, w.Body.String())
	}
	w, _ = a.req(t, "GET", fmt.Sprintf("/api/requests/%.0f/contact", req1), nil, r1)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "555-owner4") {
		t.Fatalf("expected owner contact after accept, got %d %s", w.Code, w.Body.String())
	}
	w, _ = a.req(t, "GET", fmt.Sprintf("/api/requests/%.0f/contact", req1), nil, r2)
	if w.Code != http.StatusForbidden {
		t.Fatalf("unrelated user should be forbidden, got %d", w.Code)
	}
}
