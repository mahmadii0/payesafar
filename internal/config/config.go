package config

import (
	"log"
	"os"
	"strconv"
	"time"
)

type Config struct {
	Port          string
	DatabaseDSN   string
	SessionSecure bool
	JWTSecret     string
	JWTIssuer     string
	JWTAudience   string
	JWTTTL        time.Duration
}

func Load() Config {
	port := getenv("PORT", "8080")
	secure := getenv("SESSION_SECURE", "false") == "true" || getenv("APP_ENV", "development") == "production"
	secret := getenv("JWT_SECRET","uiwg5555hlnslvytponvy%^RTG8p3tecwtk94uopreitjveowfpt5844@$")
	if len(secret) < 32 {
		log.Fatal("Set JWT_SECRET to a random secret of at least 32 bytes")
	}
	return Config{
		Port:          port,
		DatabaseDSN:   getenv("DATABASE_DSN", "payesafar:payesafar@tcp(127.0.0.1:3306)/payesafar?charset=utf8mb4&parseTime=True&loc=UTC"),
		SessionSecure: secure,
		JWTSecret:     secret,
		JWTIssuer:     getenv("JWT_ISSUER", "payesafar"),
		JWTAudience:   getenv("JWT_AUDIENCE", "payesafar-web"),
		JWTTTL:        parseDurationHours(getenv("JWT_TTL_HOURS", "168")),
	}
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func parseDurationHours(v string) time.Duration {
	hours, err := strconv.Atoi(v)
	if err != nil || hours <= 0 || hours > 24*30 {
		return 7 * 24 * time.Hour
	}
	return time.Duration(hours) * time.Hour
}
