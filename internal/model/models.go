package model

import "time"

type User struct {
	ID           uint              `json:"id" gorm:"primaryKey"`
	Name         string            `json:"name" gorm:"size:100;not null"`
	Email        string            `json:"email" gorm:"size:255;uniqueIndex;not null"`
	PasswordHash string            `json:"-" gorm:"size:255;not null"`
	Phone        string            `json:"phone,omitempty" gorm:"size:40;not null"`
	Preferences  *TravelPreference `json:"preferences,omitempty" gorm:"constraint:OnDelete:CASCADE"`
	CreatedAt    time.Time         `json:"created_at"`
	UpdatedAt    time.Time         `json:"updated_at"`
}

type TravelPreference struct {
	UserID         uint      `json:"user_id" gorm:"primaryKey"`
	Audio          string    `json:"audio" gorm:"size:20;not null"`
	TalkLevel      int       `json:"talk_level" gorm:"not null"`
	Smokes         bool      `json:"smokes"`
	AcceptsSmoking bool      `json:"accepts_smoking"`
	Punctuality    int       `json:"punctuality" gorm:"not null"`
	TravelStyle    string    `json:"travel_style" gorm:"size:20;not null"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type Trip struct {
	ID              uint          `json:"id" gorm:"primaryKey"`
	OwnerID         uint          `json:"owner_id" gorm:"index;not null"`
	Owner           User          `json:"owner" gorm:"constraint:OnDelete:CASCADE"`
	Type            string        `json:"type" gorm:"size:20;index;not null"`
	Role            string        `json:"role" gorm:"size:20;index;not null"`
	DestinationCity string        `json:"destination_city,omitempty" gorm:"size:100;index"`
	DestinationText string        `json:"destination_text,omitempty" gorm:"size:255;index"`
	DepartureAt     time.Time     `json:"departure_at" gorm:"index;not null"`
	MaxCompanions   int           `json:"max_companions" gorm:"not null"`
	Status          string        `json:"status" gorm:"size:20;index;not null"`
	Notes           string        `json:"notes,omitempty" gorm:"size:1000"`
	Requests        []JoinRequest `json:"-"`
	CreatedAt       time.Time     `json:"created_at"`
	UpdatedAt       time.Time     `json:"updated_at"`
}

type JoinRequest struct {
	ID          uint       `json:"id" gorm:"primaryKey"`
	TripID      uint       `json:"trip_id" gorm:"uniqueIndex:idx_trip_requester;index;not null"`
	Trip        Trip       `json:"trip" gorm:"constraint:OnDelete:CASCADE"`
	RequesterID uint       `json:"requester_id" gorm:"uniqueIndex:idx_trip_requester;index;not null"`
	Requester   User       `json:"requester" gorm:"constraint:OnDelete:CASCADE"`
	Status      string     `json:"status" gorm:"size:20;index;not null"`
	Message     string     `json:"message,omitempty" gorm:"size:500"`
	CreatedAt   time.Time  `json:"created_at"`
	DecidedAt   *time.Time `json:"decided_at,omitempty"`
}
