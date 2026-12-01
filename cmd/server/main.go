package main

import (
	"log"

	"payesafar/internal/config"
	"payesafar/internal/database"
	"payesafar/internal/handler"
	"payesafar/internal/middleware"
)

func main() {
	cfg := config.Load()
	db, err := database.OpenMySQL(cfg.DatabaseDSN)
	if err != nil {
		log.Fatalf("database connection failed: %v", err)
	}
	r := handler.NewRouter(db, middleware.NewSessionManager(cfg.SessionSecure))
	log.Printf("Payesafar listening on http://localhost:%s", cfg.Port)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatal(err)
	}
}
