package handler

import (
	"context"
	"errors"
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"payesafar/internal/middleware"
	"payesafar/internal/service"
	"strings"
	"testing"
	"time"
)

type fakeAI struct {
	err   error
	calls int
}

func (f *fakeAI) Extract(context.Context, string, time.Time) (service.TripDraft, error) {
	f.calls++
	return service.TripDraft{}, f.err
}
func TestPrefillLimitsAndFailures(t *testing.T) {
	f := &fakeAI{}
	uid := uint(1)
	r := gin.New()
	r.POST("/", func(c *gin.Context) { c.Set("userID", uid) }, prefillHandler(f))
	post := func(body string, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader(body)))
		if w.Code != want {
			t.Fatalf("status %d, want %d", w.Code, want)
		}
	}
	post(`{"description":"hi","origin":"home"}`, 422)
	post(`{"description":""}`, 422)
	if f.calls != 0 {
		t.Fatal("invalid input reached provider")
	}
	const body = `{"description":"station"}`
	for i := 0; i < 5; i++ {
		post(body, 200)
	}
	post(body, 429)
	uid++
	f.err = service.ErrAIDisabled
	post(body, 503)
	f.err = context.DeadlineExceeded
	post(body, 504)
	f.err = errors.New("invalid draft")
	post(body, 502)
}
func TestPrefillRequiresAuthAndOrigin(t *testing.T) {
	r := NewRouter(nil, middleware.NewJWTManager("unit-test", false, "test", "test", time.Hour))
	for _, tc := range []struct {
		origin string
		want   int
	}{{"", 403}, {"http://example.com", 401}} {
		req := httptest.NewRequest("POST", "/api/trips/prefill", nil)
		req.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != tc.want {
			t.Fatalf("status %d want %d", w.Code, tc.want)
		}
	}
}
