package handler

import (
	"errors"
	"net/http"
	"regexp"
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
	DB   *gorm.DB
	Auth *middleware.JWTManager
}

func NewRouter(db *gorm.DB, authManager *middleware.JWTManager) *gin.Engine {
	r := gin.New()
	r.Use(gin.CustomRecoveryWithWriter(nil, func(c *gin.Context, _ any) { fail(c, 500, "SERVER_ERROR", "Internal error."); c.Abort() }), middleware.CSRFMiddleware(authManager.Secure()))
	s := &Server{DB: db, Auth: authManager}

	r.Static("/css", "./frontend/css")
	r.Static("/js", "./frontend/js")
	r.Static("/assets", "./frontend/assets")
	r.GET("/", func(c *gin.Context) { c.File("./frontend/index.html") })
	r.GET("/index.html", func(c *gin.Context) { c.File("./frontend/index.html") })
	r.GET("/login.html", func(c *gin.Context) { c.File("./frontend/login.html") })
	r.GET("/dashboard.html", func(c *gin.Context) { c.File("./frontend/dashboard.html") })
	r.GET("/health", func(c *gin.Context) { ok(c, gin.H{"status": "ok"}) })

	api := r.Group("/api", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
		c.Next()
	})
	api.POST("/auth/register", s.Register)
	api.POST("/auth/login", s.Login)

	protected := api.Group("")
	protected.Use(middleware.AuthRequired(db, s.Auth))
	protected.POST("/auth/logout", s.Logout)
	protected.GET("/me", s.Me)
	protected.PUT("/me/preferences", s.PutPreferences)
	protected.POST("/trips", s.CreateTrip)
	protected.POST("/trips/prefill", prefillHandler(service.NewTripAssistant()))
	protected.GET("/trips", s.ListTrips)
	protected.GET("/trips/:id", s.GetTrip)
	protected.GET("/me/trips", s.MyTrips)
	protected.POST("/trips/:id/requests", s.CreateRequest)
	protected.GET("/me/requests", s.MyRequests)
	protected.GET("/trips/:id/requests", s.TripRequests)
	protected.PATCH("/requests/:id", s.DecideRequest)
	protected.POST("/requests/:id/accept", s.AcceptRequest)
	protected.POST("/requests/:id/reject", s.RejectRequest)
	protected.DELETE("/requests/:id", s.CancelRequest)
	protected.GET("/requests/:id/contact", s.RequestContact)
	protected.GET("/me/notifications", s.MyNotifications)
	protected.PATCH("/notifications/:id/read", s.MarkNotificationRead)

	return r
}

func ok(c *gin.Context, data any)      { c.JSON(http.StatusOK, gin.H{"data": data, "error": nil}) }
func created(c *gin.Context, data any) { c.JSON(http.StatusCreated, gin.H{"data": data, "error": nil}) }
func fail(c *gin.Context, status int, code, msg string) {
	c.JSON(status, gin.H{"data": nil, "error": gin.H{"code": code, "message": msg}})
}

func clean(s string, max int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > max {
		return string(r[:max])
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
	return gin.H{"id": u.ID, "name": u.Name, "email": u.Email, "phone": u.Phone, "student_number": u.StudentNumber, "preferences": u.Preferences, "created_at": service.FormatTehranRFC3339(u.CreatedAt), "updated_at": service.FormatTehranRFC3339(u.UpdatedAt)}
}

var mobile = regexp.MustCompile(`^09[0-9]{9}$`)

func (s *Server) Register(c *gin.Context) {
	var in struct {
		Name, Email, Password, Phone string
		StudentNumber                string `json:"student_number"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	in.Name, in.Email, in.Phone = clean(in.Name, 100), strings.ToLower(clean(in.Email, 255)), clean(in.Phone, 40)
	studentNumber, err := service.ValidateStudentNumber(in.StudentNumber)
	if err != nil {
		fail(c, http.StatusUnprocessableEntity, "INVALID_STUDENT_NUMBER", "Student number must be 14 digits with valid semester, degree, and shift digits.")
		return
	}
	if in.Name == "" || !strings.Contains(in.Email, "@") || len(in.Password) < 8 || len(in.Password) > 72 || !mobile.MatchString(in.Phone) {
		fail(c, http.StatusUnprocessableEntity, "INVALID_INPUT", "Name, valid email, student number, phone, and password of at least 8 characters are required.")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not create user.")
		return
	}
	u := model.User{Name: in.Name, Email: in.Email, Phone: in.Phone, StudentNumber: &studentNumber, TokenVersion: 1, PasswordHash: string(hash)}
	if err := s.DB.Create(&u).Error; err != nil {
		if !errors.Is(err, gorm.ErrDuplicatedKey) {
			fail(c, 500, "SERVER_ERROR", "Could not create account.")
			return
		}
		fail(c, http.StatusConflict, "ACCOUNT_EXISTS", "Email or student number is already registered.")
		return
	}
	if err := s.Auth.Create(c, u); err != nil {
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

	if err := s.Auth.Create(c, u); err != nil {
		fail(c, http.StatusInternalServerError, "SESSION_ERROR", "Could not start session.")
		return
	}
	ok(c, ownUser(u))
}

func (s *Server) Logout(c *gin.Context) {
	result := s.DB.Model(&model.User{}).Where("id = ? AND token_version = ?", middleware.CurrentUserID(c), middleware.CurrentUser(c).TokenVersion).UpdateColumn("token_version", gorm.Expr("token_version + 1"))
	if result.Error != nil {
		fail(c, 500, "SERVER_ERROR", "Could not revoke token.")
		return
	}
	s.Auth.Clear(c)
	ok(c, gin.H{"logged_out": true})
}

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
	return service.ParseTripTime(v)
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
	if !t.DepartureAt.After(service.NowTehran().UTC()) {
		return "Departure time must be in the future."
	}
	if t.MaxCompanions <= 0 || t.MaxCompanions > 20 {
		return "max_companions must be between 1 and 20."
	}
	return ""
}

func (s *Server) CreateTrip(c *gin.Context) {
	var in struct {
		Type, Role, Notes string
		DestinationCity   string `json:"destination_city"`
		DestinationText   string `json:"destination_text"`
		DepartureAt       string `json:"departure_at"`
		Mode              string `json:"departure_mode"`
		MaxCompanions     int    `json:"max_companions"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON body.")
		return
	}
	dep, err := parseTimeInput(in.DepartureAt)
	if in.Mode == "immediate" && in.Type == "intra_city" && in.DepartureAt == "" {
		dep = time.Now().UTC().Add(15 * time.Minute)
		err = nil
	} else if in.Mode != "" && in.Mode != "scheduled" {
		fail(c, 422, "INVALID_MODE", "Immediate departure is only for intra-city trips.")
		return
	}
	if err != nil {
		fail(c, http.StatusUnprocessableEntity, "INVALID_TIME", "departure_at must be Tehran local datetime or RFC3339 with timezone, e.g. 2027-01-02T15:04:05+03:30.")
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
	m := gin.H{"id": t.ID, "origin": "University", "owner_id": t.OwnerID, "type": t.Type, "role": t.Role, "destination_city": t.DestinationCity, "destination_text": t.DestinationText, "departure_at": service.FormatTehranRFC3339(t.DepartureAt), "departure_at_utc": t.DepartureAt.UTC().Format(time.RFC3339), "max_companions": t.MaxCompanions, "remaining_capacity": t.MaxCompanions - int(accepted), "status": t.Status, "notes": t.Notes, "created_at": service.FormatTehranRFC3339(t.CreatedAt), "updated_at": service.FormatTehranRFC3339(t.UpdatedAt), "compatibility": comp}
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
	q := s.DB.Preload("Owner").Where("status = ? AND departure_at > ?", "active", service.NowTehran().UTC())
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
	if err := q.Order("departure_at asc, id asc").Limit(limit).Offset(offset).Find(&trips).Error; err != nil {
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
	var req model.JoinRequest
	err := s.DB.Transaction(func(tx *gorm.DB) error {
		var trip model.Trip
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&trip, tripID).Error; err != nil {
			return err
		}
		if trip.OwnerID == uid {
			return errOwnTrip
		}
		if trip.Status != "active" || !trip.DepartureAt.After(time.Now()) {
			return errTripUnavailable
		}
		var pref model.TravelPreference
		if err := tx.First(&pref, "user_id = ?", uid).Error; errors.Is(err, gorm.ErrRecordNotFound) {
			return errPreferences
		} else if err != nil {
			return err
		}
		if !service.CompletePreferences(&pref) {
			return errPreferences
		}
		err := tx.Where("trip_id = ? AND requester_id = ?", trip.ID, uid).First(&req).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if err == nil && req.Status != "cancelled" {
			return errDuplicate
		}
		req.TripID = trip.ID
		req.RequesterID = uid
		req.Status = "pending"
		req.Message = clean(in.Message, 500)
		req.CreatedAt = time.Now().UTC()
		req.DecidedAt = nil
		req.AutoAccepted = false
		return tx.Save(&req).Error
	})
	if err != nil {
		workflowError(c, err)
		return
	}
	created(c, requestPublic(req, false))
}

// Embedded summaries omit capacity rather than guessing how many places are free.
func tripSummary(t model.Trip) gin.H {
	return gin.H{"id": t.ID, "owner": publicUser(t.Owner), "type": t.Type, "role": t.Role, "destination_city": t.DestinationCity, "destination_text": t.DestinationText, "departure_at": service.FormatTehranRFC3339(t.DepartureAt), "status": t.Status}
}

func requestPublic(r model.JoinRequest, includeTrip bool) gin.H {
	m := gin.H{"id": r.ID, "trip_id": r.TripID, "requester_id": r.RequesterID, "auto_accepted": r.AutoAccepted, "status": r.Status, "message": r.Message, "created_at": service.FormatTehranRFC3339(r.CreatedAt), "decided_at": formatOptionalTime(r.DecidedAt)}
	if r.Requester.ID != 0 {
		m["requester"] = publicUser(r.Requester)
	}
	if includeTrip && r.Trip.ID != 0 {
		m["trip"] = tripSummary(r.Trip)
	}
	return m
}

func formatOptionalTime(t *time.Time) any {
	if t == nil {
		return nil
	}
	return service.FormatTehranRFC3339(*t)
}

func (s *Server) requestWithCompatibility(r model.JoinRequest, ownerID uint) gin.H {
	m := requestPublic(r, false)
	var requesterPref, ownerPref model.TravelPreference
	if s.DB.First(&requesterPref, "user_id = ?", r.RequesterID).Error == nil && s.DB.First(&ownerPref, "user_id = ?", ownerID).Error == nil && service.CompletePreferences(&requesterPref) && service.CompletePreferences(&ownerPref) {
		m["compatibility"] = service.CalculateCompatibility(requesterPref, ownerPref)
	} else {
		m["compatibility"] = nil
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
		out = append(out, s.requestWithCompatibility(r, t.OwnerID))
	}
	ok(c, gin.H{"items": out})
}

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

func notificationResponse(n model.Notification) gin.H {
	m := gin.H{"id": n.ID, "type": n.Type, "title": n.Title, "message": n.Message, "is_read": n.IsRead, "read_at": formatOptionalTime(n.ReadAt), "created_at": service.FormatTehranRFC3339(n.CreatedAt)}
	if n.Actor != nil && n.Actor.ID != 0 {
		m["actor"] = publicUser(*n.Actor)
	}
	if n.Trip != nil && n.Trip.ID != 0 {
		m["trip_id"] = n.Trip.ID
		m["trip"] = tripSummary(*n.Trip)
	}
	if n.RequestID != nil {
		m["request_id"] = *n.RequestID
	}
	return m
}

func (s *Server) MyNotifications(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if limit < 1 || limit > 100 {
		limit = 20
	}
	var notifications []model.Notification
	if err := s.DB.Preload("Actor").Preload("Trip.Owner").Where("user_id = ?", middleware.CurrentUserID(c)).Order("created_at desc").Limit(limit).Find(&notifications).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not list notifications.")
		return
	}
	out := []gin.H{}
	for _, n := range notifications {
		out = append(out, notificationResponse(n))
	}
	ok(c, gin.H{"items": out})
}

func (s *Server) MarkNotificationRead(c *gin.Context) {
	id, okID := parseID(c, "id")
	if !okID {
		return
	}
	var n model.Notification
	if err := s.DB.First(&n, id).Error; err != nil {
		fail(c, http.StatusNotFound, "NOT_FOUND", "Notification not found.")
		return
	}
	if n.UserID != middleware.CurrentUserID(c) {
		fail(c, http.StatusForbidden, "FORBIDDEN", "You cannot update this notification.")
		return
	}
	now := time.Now().UTC()
	n.IsRead = true
	n.ReadAt = &now
	if err := s.DB.Save(&n).Error; err != nil {
		fail(c, http.StatusInternalServerError, "SERVER_ERROR", "Could not update notification.")
		return
	}
	ok(c, notificationResponse(n))
}
