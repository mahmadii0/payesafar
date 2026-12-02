package service

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const description = "من میخوام همین امروز تا بیست دقیقه دیگه برم ایستگاه راه آهن"
const stationDraft = `{"type":null,"role":null,"destination":"ایستگاه راه آهن","departureMode":"scheduled","departureAt":"2027-01-02T10:20:00+03:30","maxCompanions":null,"notes":null}`

func TestPrefillProviderContract(t *testing.T) {
	now, _ := time.Parse(time.RFC3339, "2027-01-02T06:30:00Z")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer test-only" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected outbound request")
		}
		var body struct {
			Model    string
			Messages []struct{ Role, Content string }
			Format   struct {
				Type   string
				Schema struct {
					Strict bool
					Schema struct {
						Extra    bool `json:"additionalProperties"`
						Required []string
					}
				} `json:"json_schema"`
			} `json:"response_format"`
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != "gpt-4o-mini" || body.Format.Type != "json_schema" || !body.Format.Schema.Strict || body.Format.Schema.Schema.Extra || len(body.Format.Schema.Schema.Required) != 7 {
			t.Error("missing structured outputs contract")
		}
		if len(body.Messages) != 2 || body.Messages[0].Role != "developer" || !strings.Contains(body.Messages[0].Content, "2027-01-02T10:00:00+03:30") || body.Messages[1].Role != "user" || body.Messages[1].Content != description {
			t.Error("wrong prompt context")
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]string{"content": stationDraft}}}})
	}))
	defer server.Close()
	t.Setenv("OPENAI_BASE_URL", server.URL+"/v1/")
	t.Setenv("OPENAI_API_KEY", "test-only")
	t.Setenv("OPENAI_MODEL", "")
	d, err := NewTripAssistant().Extract(context.Background(), description, now)
	if err != nil || d.Destination == nil || d.Type != nil || d.Role != nil || d.Capacity != nil {
		t.Fatalf("unexpected draft/error: %v", err)
	}
}

func TestInvalidDraft(t *testing.T) {
	now := time.Date(2027, 1, 2, 6, 30, 0, 0, time.UTC)
	for _, raw := range []string{`{}`, strings.Replace(stationDraft, `"type":null`, `"origin":"home"`, 1)} {
		if _, err := validateDraft([]byte(raw), description, now); err == nil {
			t.Error("invalid draft accepted:", raw)
		}
	}
	for _, tc := range []struct{ from, to, key string }{
		{`"maxCompanions":null`, `"maxCompanions":"many"`, "maxCompanions"},
		{`"type":null`, `"type":"flight"`, "type"}, {`"role":null`, `"role":"pilot"`, "role"}, {`"maxCompanions":null`, `"maxCompanions":21`, "maxCompanions"},
		{"2027-", "2025-", "departureAt"}, {"ایستگاه راه آهن", "Tehran", "destination"}, {"scheduled", "immediate", "departureMode"},
	} {
		d, err := validateDraft([]byte(strings.Replace(stationDraft, tc.from, tc.to, 1)), description, now)
		if err != nil {
			t.Fatal(tc.key, err)
		}
		b, _ := json.Marshal(d)
		var fields map[string]any
		json.Unmarshal(b, &fields)
		if v, ok := fields[tc.key]; !ok || v != nil {
			t.Errorf("%s not cleared", tc.key)
		}
	}
}

func TestPartialDraftAndExactOptionLabels(t *testing.T) {
	for _, tc := range []struct{ labels, tripType, role, mode string }{
		{`"type":"سفر درون‌شهری","role":"راننده هستم","departureMode":"حرکت فوری"`, "intra_city", "driver", "immediate"},
		{`"type":"سفر بین‌شهری","role":"مسافر هستم","departureMode":"زمان‌بندی مشخص"`, "inter_city", "passenger", "scheduled"},
	} {
		d, err := validateDraft([]byte(`{"destination":"station",`+tc.labels+`}`), "station", time.Now())
		if err != nil || d.Type == nil || *d.Type != tc.tripType || d.Role == nil || *d.Role != tc.role || d.Mode == nil || *d.Mode != tc.mode || d.Destination == nil || *d.Destination != "station" || d.Capacity != nil || d.Notes != nil {
			t.Fatal("partial draft or exact select label lost", err)
		}
	}
}

func TestProviderFailures(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		status     int
		want       error
	}{
		{"API error", `{"error":{"message":"upstream text"}}`, 401, errProviderStatus},
		{"refusal", `{"choices":[{"finish_reason":"stop","message":{"refusal":"declined","content":null}}]}`, 200, errRefusal},
		{"malformed envelope", "{", 200, errDraft}, {"empty response", "", 200, errDraft},
		{"empty content", `{"choices":[{"finish_reason":"stop","message":{"content":""}}]}`, 200, errDraft},
		{"malformed content", `{"choices":[{"finish_reason":"stop","message":{"content":"{"}}]}`, 200, errDraft},
		{"truncated", `{"choices":[{"finish_reason":"length","message":{"content":"{}"}}]}`, 200, errDraft},
		{"timeout", "", 0, context.DeadlineExceeded},
		{"no choices", `{"choices":[]}`, 200, errDraft},
		{"oversized response", strings.Repeat(" ", 32<<10) + `{}`, 200, errDraft},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tc.status == 0 {
					io.Copy(io.Discard, r.Body)
					<-r.Context().Done()
					return
				}
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.status)
				io.WriteString(w, tc.body)
			}))
			defer server.Close()
			t.Setenv("OPENAI_BASE_URL", server.URL)
			t.Setenv("OPENAI_API_KEY", "test-only")
			a := NewTripAssistant()
			ctx := context.Background()
			if tc.status == 0 {
				var cancel context.CancelFunc
				ctx, cancel = context.WithTimeout(ctx, 100*time.Millisecond)
				defer cancel()
			}
			d, err := a.Extract(ctx, description, time.Now())
			if !errors.Is(err, tc.want) || d != (TripDraft{}) {
				t.Fatalf("unexpected failure: %v", err)
			}
		})
	}
}

func TestPrivateDescription(t *testing.T) {
	for _, s := range []string{"", strings.Repeat("ش", 1201), "call +98 (912) 123-4567", "شماره ۰۵۱۱۱۰۵۵۳۷۳۰۰۵", "eyJabc.abcdef.test"} {
		if ValidDescription(s) {
			t.Error("private or invalid input accepted")
		}
	}
}
