package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

const CookieName = "payesafar_session"

type SessionManager struct {
	mu     sync.RWMutex
	secure bool
	tokens map[string]uint
}

func NewSessionManager(secure bool) *SessionManager {
	return &SessionManager{secure: secure, tokens: map[string]uint{}}
}

func (s *SessionManager) Create(c *gin.Context, userID uint) error {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return err
	}
	token := hex.EncodeToString(buf)
	s.mu.Lock()
	s.tokens[token] = userID
	s.mu.Unlock()
	http.SetCookie(c.Writer, &http.Cookie{Name: CookieName, Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: s.secure, Expires: time.Now().Add(7 * 24 * time.Hour)})
	return nil
}

func (s *SessionManager) Destroy(c *gin.Context) {
	if cookie, err := c.Request.Cookie(CookieName); err == nil {
		s.mu.Lock()
		delete(s.tokens, cookie.Value)
		s.mu.Unlock()
	}
	http.SetCookie(c.Writer, &http.Cookie{Name: CookieName, Value: "", Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: s.secure, MaxAge: -1})
}

func (s *SessionManager) UserID(c *gin.Context) (uint, bool) {
	cookie, err := c.Request.Cookie(CookieName)
	if err != nil || cookie.Value == "" {
		return 0, false
	}
	s.mu.RLock()
	id, ok := s.tokens[cookie.Value]
	s.mu.RUnlock()
	return id, ok
}

func AuthRequired(s *SessionManager) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, ok := s.UserID(c)
		if !ok {
			c.JSON(http.StatusUnauthorized, gin.H{"data": nil, "error": gin.H{"code": "UNAUTHENTICATED", "message": "Please log in."}})
			c.Abort()
			return
		}
		c.Set("userID", id)
		c.Next()
	}
}

func CurrentUserID(c *gin.Context) uint { return c.MustGet("userID").(uint) }
