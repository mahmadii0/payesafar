package main

import (
	"log"

	"payesafar/internal/config"
	"payesafar/internal/database"
	"payesafar/internal/handler"
	"payesafar/internal/middleware"
	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	cfg := config.Load()
	db, err := database.OpenMySQL(cfg.DatabaseDSN)
	if err != nil {
		log.Fatalf("database connection failed: %v", err)
	}
	r := handler.NewRouter(db, middleware.NewJWTManager(cfg.JWTSecret, cfg.SessionSecure, cfg.JWTIssuer, cfg.JWTAudience, cfg.JWTTTL))
	log.Printf("Payesafar listening on http://localhost:%s", cfg.Port)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatal(err)
	}
}
