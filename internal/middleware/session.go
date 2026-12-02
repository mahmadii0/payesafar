package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"payesafar/internal/model"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"gorm.io/gorm"
)

const CookieName = "payesafar_token"

type JWTManager struct {
	secret   []byte
	secure   bool
	issuer   string
	audience string
	ttl      time.Duration
}

type Claims struct {
	TokenVersion int `json:"token_version"`
	jwt.RegisteredClaims
}

func NewJWTManager(secret string, secure bool, issuer, audience string, ttl time.Duration) *JWTManager {
	return &JWTManager{secret: []byte(secret), secure: secure, issuer: issuer, audience: audience, ttl: ttl}
}

func (m *JWTManager) Create(c *gin.Context, user model.User) error {
	jti, err := randomHex(16)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	claims := Claims{
		TokenVersion: user.TokenVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Subject:   fmt.Sprintf("%d", user.ID),
			Audience:  jwt.ClaimStrings{m.audience},
			ExpiresAt: jwt.NewNumericDate(now.Add(m.ttl)),
			NotBefore: jwt.NewNumericDate(now.Add(-30 * time.Second)),
			IssuedAt:  jwt.NewNumericDate(now),
			ID:        jti,
		},
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(m.secret)
	if err != nil {
		return err
	}
	http.SetCookie(c.Writer, &http.Cookie{Name: CookieName, Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: m.secure, Expires: now.Add(m.ttl)})
	return nil
}

func (m *JWTManager) Clear(c *gin.Context) {
	http.SetCookie(c.Writer, &http.Cookie{Name: CookieName, Value: "", Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: m.secure, MaxAge: -1})
}

func (m *JWTManager) Parse(tokenString string) (*Claims, error) {
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (any, error) {
		if token.Method != jwt.SigningMethodHS256 {
			return nil, fmt.Errorf("unexpected signing method")
		}
		return m.secret, nil
	}, jwt.WithAudience(m.audience), jwt.WithIssuer(m.issuer), jwt.WithExpirationRequired(), jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}))
	if err != nil {
		return nil, err
	}
	id, idErr := strconv.ParseUint(claims.Subject, 10, 64)
	if idErr != nil || id == 0 || !token.Valid || claims.Subject == "" || claims.ID == "" || claims.TokenVersion <= 0 {
		return nil, errors.New("invalid token claims")
	}
	return claims, nil
}

func AuthRequired(db *gorm.DB, manager *JWTManager) gin.HandlerFunc {
	return func(c *gin.Context) {
		cookie, err := c.Request.Cookie(CookieName)
		if err != nil || cookie.Value == "" {
			unauthenticated(c)
			return
		}
		claims, err := manager.Parse(cookie.Value)
		if err != nil {
			unauthenticated(c)
			return
		}
		var user model.User
		if err := db.Select("id", "token_version").Where("id = ?", claims.Subject).First(&user).Error; err != nil {
			unauthenticated(c)
			return
		}
		if user.TokenVersion != claims.TokenVersion {
			unauthenticated(c)
			return
		}
		c.Set("userID", user.ID)
		c.Set("authUser", user)
		c.Next()
	}
}

func CSRFMiddleware(secure bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead || c.Request.Method == http.MethodOptions {
			c.Next()
			return
		}
		if !sameOrigin(c, secure) {
			c.JSON(http.StatusForbidden, gin.H{"data": nil, "error": gin.H{"code": "CSRF_CHECK_FAILED", "message": "Request origin is not allowed."}})
			c.Abort()
			return
		}
		c.Next()
	}
}

func sameOrigin(c *gin.Context, secure bool) bool {
	host := c.Request.Host
	if host == "" {
		return false
	}
	for _, header := range []string{"Origin", "Referer"} {
		value := c.GetHeader(header)
		if value == "" {
			continue
		}
		u, err := url.Parse(value)
		if err != nil || u.Host == "" {
			return false
		}
		scheme := "http"
		if secure || c.Request.TLS != nil {
			scheme = "https"
		}
		return u.User == nil && u.Scheme == scheme && strings.EqualFold(u.Host, host)
	}
	return false
}

func CurrentUserID(c *gin.Context) uint { return c.MustGet("userID").(uint) }

func CurrentUser(c *gin.Context) model.User { return c.MustGet("authUser").(model.User) }

func unauthenticated(c *gin.Context) {
	c.JSON(http.StatusUnauthorized, gin.H{"data": nil, "error": gin.H{"code": "UNAUTHENTICATED", "message": "Please log in."}})
	c.Abort()
}

func randomHex(bytes int) (string, error) {
	buf := make([]byte, bytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func (m *JWTManager) Secure() bool { return m.secure }
