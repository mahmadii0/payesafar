package handler

import (
	"errors"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"payesafar/internal/middleware"
	"payesafar/internal/model"
	"time"
)

var (
	errForbidden       = errors.New("forbidden")
	errState           = errors.New("invalid state")
	errFull            = errors.New("full")
	errTripUnavailable = errors.New("unavailable")
	errPreferences     = errors.New("preferences required")
	errDuplicate       = errors.New("duplicate")
	errOwnTrip         = errors.New("own trip")
)

func workflowError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		fail(c, 404, "NOT_FOUND", "Trip or request not found.")
	case errors.Is(err, errForbidden):
		fail(c, 403, "FORBIDDEN", "This operation is not permitted.")
	case errors.Is(err, errState):
		fail(c, 409, "INVALID_STATE", "Request status has changed. Refresh the list.")
	case errors.Is(err, errFull):
		fail(c, 409, "TRIP_FULL", "There are no free places.")
	case errors.Is(err, errTripUnavailable):
		fail(c, 409, "TRIP_UNAVAILABLE", "Trip is closed or past.")
	case errors.Is(err, errOwnTrip):
		fail(c, 409, "OWN_TRIP", "You cannot join your own trip.")
	case errors.Is(err, errDuplicate), errors.Is(err, gorm.ErrDuplicatedKey):
		fail(c, 409, "DUPLICATE_REQUEST", "You already requested this trip.")
	case errors.Is(err, errPreferences):
		fail(c, 422, "PREFERENCES_REQUIRED", "Complete your travel preferences first.")
	default:
		fail(c, 500, "SERVER_ERROR", "Could not update request.")
	}
}

func (s *Server) DecideRequest(c *gin.Context) {
	var input struct{ Status string }
	if c.ShouldBindJSON(&input) != nil || (input.Status != "accepted" && input.Status != "rejected") {
		fail(c, 422, "INVALID_STATUS", "Choose accepted or rejected.")
		return
	}
	s.changeRequest(c, input.Status)
}
func (s *Server) AcceptRequest(c *gin.Context) { s.changeRequest(c, "accepted") }
func (s *Server) RejectRequest(c *gin.Context) { s.changeRequest(c, "rejected") }
func (s *Server) CancelRequest(c *gin.Context) { s.changeRequest(c, "cancelled") }

// A trip's row is the mutex for every transition, including new submissions.
// Resolve the immutable trip ID outside the transaction: with MySQL repeatable
// read the first consistent snapshot must be taken *after* acquiring that lock.
func (s *Server) changeRequest(c *gin.Context, status string) {
	id, valid := parseID(c, "id")
	if !valid {
		return
	}
	uid := middleware.CurrentUserID(c)
	var ref model.JoinRequest
	if err := s.DB.Select("trip_id").First(&ref, id).Error; err != nil {
		workflowError(c, err)
		return
	}
	err := s.DB.Transaction(func(tx *gorm.DB) error {
		var trip model.Trip
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&trip, ref.TripID).Error; err != nil {
			return err
		}
		var req model.JoinRequest
		if err := tx.First(&req, id).Error; err != nil {
			return err
		}
		cancel := status == "cancelled"
		wasAccepted := req.Status == "accepted"
		if (cancel && req.RequesterID != uid) || (!cancel && trip.OwnerID != uid) {
			return errForbidden
		}
		if req.Status != "pending" && !(cancel && wasAccepted) {
			return errState
		}
		now := time.Now().UTC()
		upcoming := trip.Status == "active" && trip.DepartureAt.After(now)
		var occupied int64
		if status == "accepted" || wasAccepted {
			if err := tx.Model(&model.JoinRequest{}).Where("trip_id=? AND status='accepted'", trip.ID).Count(&occupied).Error; err != nil {
				return err
			}
		}
		if status == "accepted" {
			if !upcoming {
				return errTripUnavailable
			}
			if occupied >= int64(trip.MaxCompanions) {
				return errFull
			}
		}
		if err := tx.Model(&req).Updates(map[string]any{"status": status, "decided_at": now, "auto_accepted": false}).Error; err != nil {
			return err
		}
		notify := func(userID, requestID uint, kind string) error {
			return tx.Create(&model.Notification{UserID: userID, RequestID: &requestID, ActorID: &uid, TripID: &trip.ID, Type: kind}).Error
		}
		if !cancel {
			return notify(req.RequesterID, req.ID, "request."+status)
		}
		kind := "request.cancelled"
		if wasAccepted {
			kind = "lobby.seat_released"
		}
		if wasAccepted && upcoming && occupied == int64(trip.MaxCompanions) {
			var next model.JoinRequest
			err := tx.Where("trip_id=? AND status='pending'", trip.ID).Order("created_at, id").First(&next).Error
			if err == nil {
				if err := tx.Model(&next).Updates(map[string]any{"status": "accepted", "auto_accepted": true, "decided_at": now}).Error; err != nil {
					return err
				}
				if err := notify(next.RequesterID, next.ID, "request.auto_accepted"); err != nil {
					return err
				}
				kind = "lobby.queue_advanced"
			} else if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}
		return notify(trip.OwnerID, req.ID, kind)
	})
	if err != nil {
		workflowError(c, err)
		return
	}
	ok(c, gin.H{"status": status})
}
