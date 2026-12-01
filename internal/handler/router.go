package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"payesafar/internal/middleware"
	"payesafar/internal/model"
	"payesafar/internal/service"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Server struct {
	DB       *gorm.DB
	Sessions *middleware.SessionManager
}

func NewRouter(db *gorm.DB, sessions *middleware.SessionManager) *gin.Engine {
	r := gin.Default()
	s := &Server{DB: db, Sessions: sessions}

	r.Static("/static", "./frontend")
	r.GET("/", func(c *gin.Context) { c.File("./frontend/index.html") })
	r.GET("/health", func(c *gin.Context) { ok(c, gin.H{"status": "ok"}) })

	api := r.Group("/api")
	api.POST("/auth/register", s.Register)
	api.POST("/auth/login", s.Login)
	api.POST("/auth/logout", s.Logout)

	auth := api.Group("")
	auth.Use(middleware.AuthRequired(sessions))
	auth.GET("/me", s.Me)
	auth.PUT("/me/preferences", s.PutPreferences)
	auth.POST("/trips", s.CreateTrip)
	auth.GET("/trips", s.ListTrips)
	auth.GET("/trips/:id", s.GetTrip)
	auth.GET("/me/trips", s.MyTrips)
	auth.POST("/trips/:id/requests", s.CreateRequest)
	auth.GET("/me/requests", s.MyRequests)
	auth.GET("/trips/:id/requests", s.TripRequests)
	auth.PATCH("/requests/:id", s.DecideRequest)
	auth.GET("/requests/:id/contact", s.RequestContact)

	return r
}

func ok(c *gin.Context, data any)      { c.JSON(http.StatusOK, gin.H{"data": data, "error": nil}) }
func created(c *gin.Context, data any) { c.JSON(http.StatusCreated, gin.H{"data": data, "error": nil}) }
func fail(c *gin.Context, status int, code, msg string) {
	c.JSON(status, gin.H{"data": nil, "error": gin.H{"code": code, "message": msg}})
}

func clean(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) > max {
		return s[:max]
	}
	return s
}
func parseID(c *gin.Context, name string) (uint, bool) {
	n, err := strconv.ParseUint(c.Param(name), 10, 64)
	if err != nil || n == 0 {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Resource not found.")
		return 0, false
	}
	return uint(n), true
}

func publicUser(u model.User) gin.H { return gin.H{"id": u.ID, "name": u.Name, "email": u.Email} }
func ownUser(u model.User) gin.H {
	return gin.H{"id": u.ID, "name": u.Name, "email": u.Email, "phone": u.Phone, "preferences": u.Preferences, "created_at": u.CreatedAt, "updated_at": u.UpdatedAt}
}

func (s *Server) Register(c *gin.Context) {
	var in struct{ Name, Email, Password, Phone string }
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	in.Name, in.Email, in.Phone = clean(in.Name, 100), strings.ToLower(clean(in.Email, 255)), clean(in.Phone, 40)
	if in.Name == "" || !strings.Contains(in.Email, "@") || len(in.Password) < 8 || in.Phone == "" {
		fail(c, http.StatusUnprocessableEntity, "INVALID_INPUT", "Name, valid email, phone, and password of at least 8 characters are required.")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not create user.")
		return
	}
	u := model.User{Name: in.Name, Email: in.Email, Phone: in.Phone, PasswordHash: string(hash)}
	if err := s.DB.Create(&u).Error; err != nil {
		fail(c, http.StatusConflict, "EMAIL_EXISTS", "Email is already registered.")
		return
	}
	if err := s.Sessions.Create(c, u.ID); err != nil {
		fail(c, http.StatusInternalServerError, "SESSION_ERROR", "Could not start session.")
		return
	}
	created(c, ownUser(u))
}

func (s *Server) Login(c *gin.Context) {
	var in struct{ Email, Password string }
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	var u model.User
	if err := s.DB.Where("email = ?", strings.ToLower(clean(in.Email, 255))).First(&u).Error; err != nil || bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(in.Password)) != nil {
		fail(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password.")
		return
	}
	if err := s.Sessions.Create(c, u.ID); err != nil {
		fail(c, http.StatusInternalServerError, "SESSION_ERROR", "Could not start session.")
		return
	}
	ok(c, ownUser(u))
}

func (s *Server) Logout(c *gin.Context) { s.Sessions.Destroy(c); ok(c, gin.H{"logged_out": true}) }

func (s *Server) Me(c *gin.Context) {
	var u model.User
	if err := s.DB.Preload("Preferences").First(&u, middleware.CurrentUserID(c)).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "User not found.")
		return
	}
	ok(c, ownUser(u))
}

func (s *Server) PutPreferences(c *gin.Context) {
	var in model.TravelPreference
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	p := model.TravelPreference{UserID: middleware.CurrentUserID(c), Audio: clean(in.Audio, 20), TalkLevel: in.TalkLevel, Smokes: in.Smokes, AcceptsSmoking: in.AcceptsSmoking, Punctuality: in.Punctuality, TravelStyle: clean(in.TravelStyle, 20)}
	if !service.CompletePreferences(&p) {
		fail(c, http.StatusUnprocessableEntity, "INVALID_PREFERENCES", "Preferences must use allowed values and levels 1-3.")
		return
	}
	if err := s.DB.Save(&p).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not save preferences.")
		return
	}
	ok(c, p)
}

func parseTimeInput(v string) (time.Time, error) {
	if v == "" {
		return time.Time{}, errors.New("missing time")
	}
	t, err := time.Parse(time.RFC3339, v)
	if err != nil {
		return time.Time{}, err
	}
	return t.UTC(), nil
}

func validateTrip(t *model.Trip) string {
	if t.Type != "intra_city" && t.Type != "inter_city" {
		return "Trip type must be intra_city or inter_city."
	}
	if t.Role != "driver" && t.Role != "passenger" {
		return "Role must be driver or passenger."
	}
	if t.Type == "inter_city" && t.DestinationCity == "" {
		return "destination_city is required for inter-city trips."
	}
	if t.Type == "intra_city" && t.DestinationText == "" {
		return "destination_text is required for intra-city trips."
	}
	if !t.DepartureAt.After(time.Now().UTC()) {
		return "Departure time must be in the future."
	}
	if t.MaxCompanions <= 0 || t.MaxCompanions > 20 {
		return "max_companions must be between 1 and 20."
	}
	return ""
}

func (s *Server) CreateTrip(c *gin.Context) {
	var in struct {
		Type, Role, DestinationCity, DestinationText, DepartureAt, Notes string
		MaxCompanions                                                    int
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	dep, err := parseTimeInput(in.DepartureAt)
	if err != nil {
		fail(c, http.StatusUnprocessableEntity, "INVALID_TIME", "departure_at must be RFC3339 with timezone, e.g. 2027-01-02T15:04:05+03:30.")
		return
	}
	t := model.Trip{OwnerID: middleware.CurrentUserID(c), Type: clean(in.Type, 20), Role: clean(in.Role, 20), DestinationCity: clean(in.DestinationCity, 100), DestinationText: clean(in.DestinationText, 255), DepartureAt: dep, MaxCompanions: in.MaxCompanions, Status: "active", Notes: clean(in.Notes, 1000)}
	if msg := validateTrip(&t); msg != "" {
		fail(c, http.StatusUnprocessableEntity, "INVALID_TRIP", msg)
		return
	}
	if err := s.DB.Create(&t).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not create trip.")
		return
	}
	created(c, tripResponse(t, 0, nil, false))
}

func tripResponse(t model.Trip, accepted int64, comp any, includeOwner bool) gin.H {
	m := gin.H{"id": t.ID, "origin": "University", "owner_id": t.OwnerID, "type": t.Type, "role": t.Role, "destination_city": t.DestinationCity, "destination_text": t.DestinationText, "departure_at": t.DepartureAt, "max_companions": t.MaxCompanions, "remaining_capacity": t.MaxCompanions - int(accepted), "status": t.Status, "notes": t.Notes, "created_at": t.CreatedAt, "updated_at": t.UpdatedAt, "compatibility": comp}
	if includeOwner {
		m["owner"] = publicUser(t.Owner)
	}
	return m
}

func (s *Server) acceptedCount(tripID uint) int64 {
	var n int64
	s.DB.Model(&model.JoinRequest{}).Where("trip_id = ? AND status = ?", tripID, "accepted").Count(&n)
	return n
}

func (s *Server) ListTrips(c *gin.Context) {
	q := s.DB.Preload("Owner").Where("status = ? AND departure_at > ?", "active", time.Now().UTC())
	if v := c.Query("type"); v != "" {
		q = q.Where("type = ?", v)
	}
	if v := c.Query("role"); v != "" {
		q = q.Where("role = ?", v)
	}
	if v := clean(c.Query("destination"), 100); v != "" {
		like := "%" + v + "%"
		q = q.Where("destination_city LIKE ? OR destination_text LIKE ?", like, like)
	}
	if v := c.Query("from"); v != "" {
		if t, err := parseTimeInput(v); err == nil {
			q = q.Where("departure_at >= ?", t)
		}
	}
	if v := c.Query("to"); v != "" {
		if t, err := parseTimeInput(v); err == nil {
			q = q.Where("departure_at <= ?", t)
		}
	}
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if offset < 0 {
		offset = 0
	}
	var trips []model.Trip
	if err := q.Order("departure_at asc").Limit(limit).Offset(offset).Find(&trips).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not list trips.")
		return
	}
	out := []gin.H{}
	for _, t := range trips {
		out = append(out, tripResponse(t, s.acceptedCount(t.ID), nil, true))
	}
	ok(c, gin.H{"items": out, "limit": limit, "offset": offset})
}

func (s *Server) compatibilityFor(c *gin.Context, ownerID uint) any {
	var mine, owner model.TravelPreference
	if s.DB.First(&mine, "user_id = ?", middleware.CurrentUserID(c)).Error != nil || s.DB.First(&owner, "user_id = ?", ownerID).Error != nil {
		return nil
	}
	if !service.CompletePreferences(&mine) || !service.CompletePreferences(&owner) {
		return nil
	}
	res := service.CalculateCompatibility(mine, owner)
	return res
}

func (s *Server) GetTrip(c *gin.Context) {
	id, okID := parseID(c, "id")
	if !okID {
		return
	}
	var t model.Trip
	if err := s.DB.Preload("Owner").First(&t, id).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Trip not found.")
		return
	}
	ok(c, tripResponse(t, s.acceptedCount(t.ID), s.compatibilityFor(c, t.OwnerID), true))
}

func (s *Server) MyTrips(c *gin.Context) {
	var trips []model.Trip
	if err := s.DB.Where("owner_id = ?", middleware.CurrentUserID(c)).Order("departure_at desc").Find(&trips).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not list your trips.")
		return
	}
	out := []gin.H{}
	for _, t := range trips {
		out = append(out, tripResponse(t, s.acceptedCount(t.ID), nil, false))
	}
	ok(c, gin.H{"items": out})
}

func (s *Server) CreateRequest(c *gin.Context) {
	tripID, okID := parseID(c, "id")
	if !okID {
		return
	}
	var in struct{ Message string }
	if err := c.ShouldBindJSON(&in); err != nil && err.Error() != "EOF" {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	uid := middleware.CurrentUserID(c)
	var t model.Trip
	if err := s.DB.First(&t, tripID).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Trip not found.")
		return
	}
	if t.OwnerID == uid {
		fail(c, http.StatusConflict, "OWN_TRIP", "You cannot request to join your own trip.")
		return
	}
	var pref model.TravelPreference
	if err := s.DB.First(&pref, "user_id = ?", uid).Error; err != nil || !service.CompletePreferences(&pref) {
		fail(c, http.StatusUnprocessableEntity, "PREFERENCES_REQUIRED", "Complete travel preferences before requesting to join.")
		return
	}
	if t.Status != "active" || !t.DepartureAt.After(time.Now().UTC()) {
		fail(c, http.StatusConflict, "TRIP_UNAVAILABLE", "Trip is closed or in the past.")
		return
	}
	if s.acceptedCount(t.ID) >= int64(t.MaxCompanions) {
		fail(c, http.StatusConflict, "TRIP_FULL", "Trip has no remaining capacity.")
		return
	}
	req := model.JoinRequest{TripID: t.ID, RequesterID: uid, Status: "pending", Message: clean(in.Message, 500)}
	if err := s.DB.Create(&req).Error; err != nil {
		fail(c, http.StatusConflict, "DUPLICATE_REQUEST", "You already requested this trip.")
		return
	}
	created(c, req)
}

func requestPublic(r model.JoinRequest, includeTrip bool) gin.H {
	m := gin.H{"id": r.ID, "trip_id": r.TripID, "requester_id": r.RequesterID, "status": r.Status, "message": r.Message, "created_at": r.CreatedAt, "decided_at": r.DecidedAt}
	if r.Requester.ID != 0 {
		m["requester"] = publicUser(r.Requester)
	}
	if includeTrip && r.Trip.ID != 0 {
		m["trip"] = tripResponse(r.Trip, 0, nil, true)
	}
	return m
}

func (s *Server) MyRequests(c *gin.Context) {
	var reqs []model.JoinRequest
	if err := s.DB.Preload("Trip.Owner").Where("requester_id = ?", middleware.CurrentUserID(c)).Order("created_at desc").Find(&reqs).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not list requests.")
		return
	}
	out := []gin.H{}
	for _, r := range reqs {
		out = append(out, requestPublic(r, true))
	}
	ok(c, gin.H{"items": out})
}

func (s *Server) TripRequests(c *gin.Context) {
	tripID, okID := parseID(c, "id")
	if !okID {
		return
	}
	var t model.Trip
	if err := s.DB.First(&t, tripID).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Trip not found.")
		return
	}
	if t.OwnerID != middleware.CurrentUserID(c) {
		fail(c, http.StatusForbidden, "FORBIDDEN", "Only the trip owner can view requests.")
		return
	}
	var reqs []model.JoinRequest
	if err := s.DB.Preload("Requester").Where("trip_id = ?", tripID).Order("created_at desc").Find(&reqs).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not list requests.")
		return
	}
	out := []gin.H{}
	for _, r := range reqs {
		out = append(out, requestPublic(r, false))
	}
	ok(c, gin.H{"items": out})
}

func (s *Server) DecideRequest(c *gin.Context) {
	id, okID := parseID(c, "id")
	if !okID {
		return
	}
	var in struct{ Status string }
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	if in.Status != "accepted" && in.Status != "rejected" {
		fail(c, http.StatusUnprocessableEntity, "INVALID_STATUS", "Status must be accepted or rejected.")
		return
	}
	uid := middleware.CurrentUserID(c)
	err := s.DB.Transaction(func(tx *gorm.DB) error {
		var r model.JoinRequest
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Trip").First(&r, id).Error; err != nil {
			return err
		}
		if r.Trip.OwnerID != uid {
			return errForbidden
		}
		if r.Status != "pending" {
			return errConflict
		}
		if in.Status == "accepted" {
			var t model.Trip
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&t, r.TripID).Error; err != nil {
				return err
			}
			if t.Status != "active" || !t.DepartureAt.After(time.Now().UTC()) {
				return errTripUnavailable
			}
			var accepted int64
			if err := tx.Model(&model.JoinRequest{}).Where("trip_id = ? AND status = ?", r.TripID, "accepted").Count(&accepted).Error; err != nil {
				return err
			}
			if accepted >= int64(t.MaxCompanions) {
				return errFull
			}
		}
		now := time.Now().UTC()
		r.Status = in.Status
		r.DecidedAt = &now
		return tx.Save(&r).Error
	})
	if err != nil {
		switch {
		case errors.Is(err, gorm.ErrRecordNotFound):
			fail(c, http.StatusNotFound, "NOT_FOUND", "Request not found.")
		case errors.Is(err, errForbidden):
			fail(c, http.StatusForbidden, "FORBIDDEN", "Only the trip owner can decide requests.")
		case errors.Is(err, errConflict):
			fail(c, http.StatusConflict, "ALREADY_DECIDED", "Request has already been decided.")
		case errors.Is(err, errTripUnavailable):
			fail(c, http.StatusConflict, "TRIP_UNAVAILABLE", "Trip is closed or in the past.")
		case errors.Is(err, errFull):
			fail(c, http.StatusConflict, "TRIP_FULL", "Trip has no remaining capacity.")
		default:
			fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not decide request.")
		}
		return
	}
	ok(c, gin.H{"status": in.Status})
}

var errForbidden = errors.New("forbidden")
var errConflict = errors.New("conflict")
var errTripUnavailable = errors.New("trip unavailable")
var errFull = errors.New("full")

func (s *Server) RequestContact(c *gin.Context) {
	id, okID := parseID(c, "id")
	if !okID {
		return
	}
	var r model.JoinRequest
	if err := s.DB.Preload("Trip.Owner").Preload("Requester").First(&r, id).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Request not found.")
		return
	}
	uid := middleware.CurrentUserID(c)
	if r.Status != "accepted" || (uid != r.RequesterID && uid != r.Trip.OwnerID) {
		fail(c, http.StatusForbidden, "FORBIDDEN", "Contact is available only after acceptance to the two relevant users.")
		return
	}
	if uid == r.RequesterID {
		ok(c, gin.H{"name": r.Trip.Owner.Name, "phone": r.Trip.Owner.Phone, "role": "trip_owner"})
		return
	}
	ok(c, gin.H{"name": r.Requester.Name, "phone": r.Requester.Phone, "role": "requester"})
}
