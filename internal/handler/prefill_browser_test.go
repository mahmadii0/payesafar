package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"payesafar/internal/middleware"
	"payesafar/internal/service"
)

// Optional real-browser contract test. Only the identity and provider are fixtures;
// the dashboard router, request helper, CSRF check, extractor and handler are real.
func TestPrefillDashboardBrowser(t *testing.T) {
	browser := os.Getenv("PREFILL_CHROME")
	if browser == "" {
		t.Skip("set PREFILL_CHROME to a Chromium executable")
	}
	var extracted, created atomic.Int32
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		extracted.Add(1)
		const content = `{"type":"سفر درون‌شهری","role":"راننده هستم","destination":"ایستگاه راه‌آهن","departureMode":"scheduled","departureAt":"2099-04-05T14:50:00Z","maxCompanions":3,"notes":"بدون چمدان"}`
		json.NewEncoder(w).Encode(map[string]any{"choices": []any{map[string]any{"finish_reason": "stop", "message": map[string]string{"role": "assistant", "content": content}}}})
	}))
	defer provider.Close()
	t.Setenv("OPENAI_API_KEY", "test-only")
	t.Setenv("OPENAI_BASE_URL", provider.URL)
	r := gin.New()
	r.Use(middleware.CSRFMiddleware(false))
	r.POST("/api/trips/prefill", func(c *gin.Context) { c.Set("userID", uint(1)) }, prefillHandler(service.NewTripAssistant()))
	r.POST("/api/trips", func(c *gin.Context) { created.Add(1); c.Status(400) })
	r.GET("/api/me", func(c *gin.Context) { ok(c, gin.H{"id": 1, "name": "Fixture"}) })
	r.GET("/api/me/notifications", func(c *gin.Context) { ok(c, gin.H{"notifications": []any{}}) })
	mux := http.NewServeMux()
	mux.Handle("/api/", r)
	mux.Handle("/", http.FileServer(http.Dir(filepath.Join("..", "..", "frontend"))))
	mux.HandleFunc("/probe", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(`<!doctype html><meta charset=utf-8><output>waiting</output><iframe src="/dashboard.html#/create-trip"></iframe><script>
const frame=document.querySelector('iframe'), out=document.querySelector('output'); let sent=false;
const timer=setInterval(()=>{const d=frame.contentDocument, text=d.getElementById('tripDescription'); if (!text) return;
 if(!sent){sent=true;text.value='سفر درون‌شهری، راننده هستم، مقصد ایستگاه راه‌آهن در تاریخ ۲۰۹۹/۰۴/۰۵ ساعت ۱۸:۲۰ با سه همراه، بدون چمدان';text.form.requestSubmit();return}
 if(d.querySelector('.trip-create-layout').hidden)return; clearInterval(timer);
 for(const [id,name,v] of [['tripType','type','intra_city'],['tripRole','role','driver'],['tripDestination','destination','ایستگاه راه‌آهن'],['departureMode','departureMode','scheduled'],['departureAt','departureAt','2099-04-05T18:20'],['maxCompanions','maxCompanions','3'],['tripNotes','notes','بدون چمدان']]){
 const c=d.getElementById(id); if(c?.value!==v||c.name!==name||!c.getClientRects().length||c.disabled||c.readOnly){out.textContent='failed: '+id;return}}
 d.getElementById('tripDestination').value='edited';out.textContent=d.getElementById('tripDestination').value==='edited'?'PASS':'not editable';},50);
</script>`))
	})
	app := httptest.NewServer(mux)
	defer app.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	output, err := exec.CommandContext(ctx, browser, "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--user-data-dir="+t.TempDir(), "--dump-dom", "--virtual-time-budget=5000", app.URL+"/probe").Output()
	if err != nil || !strings.Contains(string(output), "<output>PASS</output>") || extracted.Load() != 1 || created.Load() != 0 {
		t.Fatalf("browser check: %v; provider requests=%d create requests=%d; probe: %s", err, extracted.Load(), created.Load(), strings.SplitN(string(output), "<script>", 2)[0])
	}
}
