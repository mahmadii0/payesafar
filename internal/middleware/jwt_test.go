package middleware

import (
	"net/http/httptest"
	"testing"
	"time"

	"payesafar/internal/model"

	"github.com/gin-gonic/gin"
)

func TestJWTParseRejectsInvalidSignatureAndExpired(t *testing.T) {
	good := NewJWTManager("this-secret-is-long-enough-for-tests", false, "payesafar", "payesafar-web", time.Hour)
	bad := NewJWTManager("different-secret-for-tests", false, "payesafar", "payesafar-web", time.Hour)
	cookieCtx := newTestGinContext()
	if err := good.Create(cookieCtx, model.User{ID: 10, TokenVersion: 2}); err != nil {
		t.Fatal(err)
	}
	raw := cookieValue(t, cookieCtx.Writer.Header().Values("Set-Cookie")[0])
	claims, err := good.Parse(raw)
	if err != nil {
		t.Fatalf("good token rejected: %v", err)
	}
	if claims.Subject != "10" || claims.TokenVersion != 2 {
		t.Fatalf("unexpected claims: %#v", claims)
	}
	if _, err := bad.Parse(raw); err == nil {
		t.Fatal("token with invalid signature accepted")
	}
	expired := NewJWTManager("this-secret-is-long-enough-for-tests", false, "payesafar", "payesafar-web", -time.Hour)
	cookieCtx = newTestGinContext()
	if err := expired.Create(cookieCtx, model.User{ID: 10, TokenVersion: 1}); err != nil {
		t.Fatal(err)
	}
	if _, err := good.Parse(cookieValue(t, cookieCtx.Writer.Header().Values("Set-Cookie")[0])); err == nil {
		t.Fatal("expired token accepted")
	}
}

func newTestGinContext() *gin.Context {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	return c
}

func cookieValue(t *testing.T, setCookie string) string {
	t.Helper()
	start := len(CookieName) + 1
	if len(setCookie) <= start {
		t.Fatalf("bad Set-Cookie: %q", setCookie)
	}
	end := start
	for end < len(setCookie) && setCookie[end] != ';' {
		end++
	}
	return setCookie[start:end]
}
