package middleware

import (
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"testing"
)

func TestUnsafeRequestsRequireSameOrigin(t *testing.T) {
	r := gin.New()
	r.Use(CSRFMiddleware(true))
	r.POST("/", func(c *gin.Context) { c.Status(204) })
	for _, tc := range []struct {
		origin, referer string
		status          int
	}{{"", "", 403}, {"https://other.test", "", 403}, {"null", "", 403}, {"http://example.com", "", 403}, {"https://example.com", "", 204}, {"", "https://example.com/path", 204}} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/", nil)
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("Referer", tc.referer)
		r.ServeHTTP(w, req)
		if w.Code != tc.status {
			t.Errorf("origin=%q referer=%q: %d", tc.origin, tc.referer, w.Code)
		}
	}
}
