package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"payesafar/internal/middleware"
	"payesafar/internal/service"

	"github.com/gin-gonic/gin"
)

type fakeAI struct {
	err   error
	calls int
}

func TestProviderToFormContract(t *testing.T) {
	const partial = `{"type":null,"role":null,"destination":"station","departureMode":"scheduled","departureAt":"2099-01-02T06:50:00Z","maxCompanions":null,"notes":"not in the description"}`
	const blank = `{"type":null,"role":null,"destination":null,"departureMode":null,"departureAt":null,"maxCompanions":null,"notes":null}`
	for _, tc := range []struct {
		name, content string
		status        int
	}{
		{"valid fields survive an ungrounded note", partial, 200}, {"nothing to apply", blank, 422},
	} {
		t.Run(tc.name, func(t *testing.T) {
			provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]any{"object": "chat.completion", "choices": []any{map[string]any{"index": 0, "finish_reason": "stop", "message": map[string]any{"role": "assistant", "content": tc.content, "refusal": nil}}}})
			}))
			defer provider.Close()
			t.Setenv("OPENAI_API_KEY", "test-only")
			t.Setenv("OPENAI_BASE_URL", provider.URL)
			r := gin.New()
			r.POST("/api/trips/prefill", func(c *gin.Context) { c.Set("userID", uint(1)) }, prefillHandler(service.NewTripAssistant()))
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest("POST", "/api/trips/prefill", strings.NewReader(`{"description":"station on January 2 2099 at 10:20 Tehran time"}`)))
			if w.Code != tc.status {
				t.Fatalf("status %d, want %d", w.Code, tc.status)
			}
			var got map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if tc.status == 200 {
				want := map[string]any{"data": map[string]any{"type": nil, "role": nil, "destination": "station", "departureMode": "scheduled", "departureAt": "2099-01-02T10:20:00+03:30", "maxCompanions": nil, "notes": nil}, "error": nil}
				if !reflect.DeepEqual(got, want) {
					t.Fatal("unexpected wire contract", got)
				}
			} else if got["error"].(map[string]any)["code"] != "AI_EMPTY_DRAFT" {
				t.Fatal("missing empty-draft error")
			}
		})
	}
}

func (f *fakeAI) Extract(context.Context, string, time.Time) (service.TripDraft, error) {
	f.calls++
	destination := "station"
	return service.TripDraft{Destination: &destination}, f.err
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
