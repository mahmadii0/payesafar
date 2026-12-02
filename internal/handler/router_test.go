//go:build integration

package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"gorm.io/driver/mysql"
	"gorm.io/gorm/logger"
	"gorm.io/gorm/schema"
	"net/http"
	"net/http/httptest"
	"os"
	"payesafar/internal/model"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"payesafar/internal/database"
	"payesafar/internal/middleware"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type testApp struct {
	db *gorm.DB
	r  *gin.Engine
}

func newTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	gin.SetMode(gin.TestMode)
	var conn gorm.Dialector = sqlite.Open("file:" + t.Name() + "?mode=memory&cache=shared")
	if dsn := os.Getenv("TEST_MYSQL_DSN"); dsn != "" {
		conn = mysql.Open(dsn)
	}
	db, err := gorm.Open(conn, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: fmt.Sprintf("it%x_", time.Now().UnixNano())}, TranslateError: true, Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}

	sqlDB, _ := db.DB()
	t.Cleanup(func() { sqlDB.Close() })
	return db
}

func newTestApp(t *testing.T) *testApp {
	db := newTestDB(t)
	if err := database.AutoMigrate(db); err != nil {
		t.Fatal(err)
	}
	return &testApp{db: db, r: NewRouter(db, middleware.NewJWTManager(strings.Repeat("x", 32), false, "test", "web", time.Hour))}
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
	req.Header.Set("Origin", "http://example.com")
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

var seq atomic.Uint32

func register(t *testing.T, a *testApp, suffix string) *http.Cookie {
	t.Helper()
	w, _ := a.req(t, "POST", "/api/auth/register", map[string]any{"name": "User " + suffix, "email": suffix + "@example.edu", "password": "password123", "student_number": fmt.Sprintf("05111055373%03d", seq.Add(1)), "phone": "09111111111"})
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
	if strings.Contains(w.Body.String(), "09111111111") {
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
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "09111111111") {
		t.Fatalf("expected owner contact after accept, got %d %s", w.Code, w.Body.String())
	}
	w, _ = a.req(t, "GET", fmt.Sprintf("/api/requests/%.0f/contact", req1), nil, r2)
	if w.Code != http.StatusForbidden {
		t.Fatalf("unrelated user should be forbidden, got %d", w.Code)
	}
}

func TestLegacyMigration(t *testing.T) {
	db := newTestDB(t)
	name := db.NamingStrategy.TableName("User")
	// Same required columns as the original schema; two legacy accounts must both keep NULL.
	type legacy struct {
		ID                   uint   `gorm:"primaryKey"`
		Name                 string `gorm:"size:100;not null"`
		Email                string `gorm:"size:255;not null"`
		PasswordHash         string `gorm:"size:255;not null"`
		Phone                string `gorm:"size:40;not null"`
		CreatedAt, UpdatedAt time.Time
	}
	if err := db.Table(name).AutoMigrate(&legacy{}); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 2; i++ {
		if err := db.Table(name).Create(&legacy{Name: "Legacy", Email: fmt.Sprintf("%d@legacy.edu", i), PasswordHash: "original-hash", Phone: "legacy phone"}).Error; err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 2; i++ {
		if err := database.AutoMigrate(db); err != nil {
			t.Fatal(err)
		}
	}
	var users []model.User
	if err := db.Order("id").Find(&users).Error; err != nil || len(users) != 2 {
		t.Fatalf("legacy accounts: %v %d", err, len(users))
	}
	for _, u := range users {
		if u.StudentNumber != nil || u.TokenVersion != 1 || u.PasswordHash != "original-hash" {
			t.Fatal("legacy account changed")
		}
	}
}

func TestConcurrentDecisions(t *testing.T) {
	a := newTestApp(t)
	if a.db.Dialector.Name() != "mysql" {
		t.Skip("requires InnoDB row locks")
	}
	owner := register(t, a, "concurrent-owner")
	one := register(t, a, "concurrent-one")
	two := register(t, a, "concurrent-two")
	prefs(t, a, one)
	prefs(t, a, two)
	trip := createTrip(t, a, owner, 1)
	ids := []float64{requestJoin(t, a, one, trip), requestJoin(t, a, two, trip)}
	start := make(chan struct{})
	done := make(chan int, 2)
	for _, id := range ids {
		go func(id float64) {
			<-start
			w, _ := a.req(t, "POST", fmt.Sprintf("/api/requests/%.0f/accept", id), nil, owner)
			done <- w.Code
		}(id)
	}
	close(start)
	x, y := <-done, <-done
	if !(x == 200 && y == 409 || y == 200 && x == 409) {
		t.Fatalf("decisions returned %d and %d", x, y)
	}
	var waiting model.JoinRequest
	if err := a.db.Where("trip_id=? AND status='pending'", trip).First(&waiting).Error; err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/api/requests/%d/reject", waiting.ID)
	w, _ := a.req(t, "POST", path, nil, owner)
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	w, _ = a.req(t, "POST", path, nil, owner)
	if w.Code != 409 {
		t.Fatal(w.Code)
	}
}

func TestUpcomingAndImmediate(t *testing.T) {
	a := newTestApp(t)
	o := register(t, a, "immediate")
	for _, state := range []string{"past", "closed"} {
		id := createTrip(t, a, o, 1)
		k, v := "status", any("closed")
		if state == "past" {
			k, v = "departure_at", time.Now().UTC().Add(-time.Hour)
		}
		if err := a.db.Model(&model.Trip{}).Where("id=?", id).Update(k, v).Error; err != nil {
			t.Fatal(err)
		}
	}
	w, _ := a.req(t, "POST", "/api/trips", map[string]any{"type": "intra_city", "destination_text": "Campus gate", "role": "passenger", "departure_mode": "immediate", "max_companions": 1}, o)
	if w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	w, data := a.req(t, "GET", "/api/trips", nil, o)
	items := data["data"].(map[string]any)["items"].([]any)
	if w.Code != 200 || len(items) != 1 || items[0].(map[string]any)["destination_text"] != "Campus gate" {
		t.Fatal("incorrect upcoming list")
	}
}

func TestRegisterDuplicateAndLogoutReplay(t *testing.T) {
	a := newTestApp(t)
	cookie := register(t, a, "jwt-user")
	w, out := a.req(t, "GET", "/api/me", nil, cookie)
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	sn := out["data"].(map[string]any)["student_number"]
	w, _ = a.req(t, "POST", "/api/auth/register", map[string]any{"student_number": sn, "email": "another@example.edu", "password": "password123", "name": "Another", "phone": "09222222222"})
	if w.Code != 409 {
		t.Fatal(w.Code)
	}
	w, _ = a.req(t, "POST", "/api/auth/logout", nil, cookie)
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	w, _ = a.req(t, "GET", "/api/me", nil, cookie)
	if w.Code != 401 {
		t.Fatal("revoked cookie accepted")
	}
}

func TestQueueNotificationsAndPrivacy(t *testing.T) {
	a := newTestApp(t)
	o := register(t, a, "host")
	r := register(t, a, "one")
	next := register(t, a, "two")
	for _, c := range []*http.Cookie{o, r, next} {
		prefs(t, a, c)
	}
	trip := createTrip(t, a, o, 1)
	first := requestJoin(t, a, r, trip)
	second := requestJoin(t, a, next, trip)
	firstPath := fmt.Sprintf("/api/requests/%.0f", first)
	secondPath := fmt.Sprintf("/api/requests/%.0f", second)
	check := func(method, path string, c *http.Cookie, want int) map[string]any {
		t.Helper()
		w, data := a.req(t, method, path, nil, c)
		if w.Code != want {
			t.Fatalf("%s %s: %d want %d", method, path, w.Code, want)
		}
		return data
	}
	check("POST", firstPath+"/accept", o, 200)
	check("DELETE", firstPath, next, 403)
	check("DELETE", firstPath, r, 200)
	check("GET", firstPath+"/contact", r, 403)
	check("GET", secondPath+"/contact", next, 200)
	check("GET", secondPath+"/contact", r, 403)
	items := check("GET", "/api/me/notifications", next, 200)["data"].(map[string]any)["items"].([]any)
	n := items[0].(map[string]any)
	if n["type"] != "request.auto_accepted" {
		t.Fatal(n["type"])
	}
	read := fmt.Sprintf("/api/notifications/%.0f/read", n["id"])
	check("PATCH", read, r, 403)
	check("PATCH", read, next, 200)
	for _, path := range []string{"/api/trips", fmt.Sprintf("/api/trips/%.0f", trip), fmt.Sprintf("/api/trips/%.0f/requests", trip), "/api/me/notifications", "/api/me/requests"} {
		data := check("GET", path, o, 200)
		raw, _ := json.Marshal(data)
		if bytes.Contains(raw, []byte(`"phone"`)) || bytes.Contains(raw, []byte(`"student_number"`)) {
			t.Fatal("private fields in", path)
		}
	}
}
