package config

import "os"

type Config struct {
	Port          string
	DatabaseDSN   string
	SessionSecure bool
}

func Load() Config {
	port := getenv("PORT", "8080")
	secure := getenv("SESSION_SECURE", "false") == "true" || getenv("APP_ENV", "development") == "production"
	return Config{
		Port:          port,
		DatabaseDSN:   getenv("DATABASE_DSN", "payesafar:payesafar@tcp(127.0.0.1:3306)/payesafar?charset=utf8mb4&parseTime=True&loc=UTC"),
		SessionSecure: secure,
	}
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
