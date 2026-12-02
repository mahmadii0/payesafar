package handler

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/gin-gonic/gin"
	"io"
	"payesafar/internal/middleware"
	"payesafar/internal/service"
	"strings"
	"sync"
	"time"
)

type extractor interface {
	Extract(context.Context, string, time.Time) (service.TripDraft, error)
}

func prefillHandler(ai extractor) gin.HandlerFunc {
	// Per-process minute buckets: only authenticated IDs and counts, never text.
	var mu sync.Mutex
	var minute int64
	counts := map[uint]int{}
	allow := func(id uint, now time.Time) bool {
		mu.Lock()
		defer mu.Unlock()
		m := now.Unix() / 60
		if m != minute {
			minute = m
			counts = map[uint]int{}
		}
		if counts[id] >= 5 {
			return false
		}
		counts[id]++
		return true
	}
	return func(c *gin.Context) {
		var input struct {
			Description string `json:"description"`
		}
		dec := json.NewDecoder(c.Request.Body)
		dec.DisallowUnknownFields()
		if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF || !service.ValidDescription(input.Description) {
			fail(c, 422, "INVALID_DESCRIPTION", "توضیح کوتاهی (حداکثر ۱۲۰۰ نویسه) بدون شماره تماس، شماره دانشجویی یا توکن بنویسید.")
			return
		}
		now := time.Now()
		if !allow(middleware.CurrentUserID(c), now) {
			c.Header("Retry-After", "60")
			fail(c, 429, "AI_RATE_LIMIT", "تعداد درخواست‌ها زیاد است. یک دقیقه دیگر تلاش کنید یا فرم را دستی پر کنید.")
			return
		}
		draft, err := ai.Extract(c.Request.Context(), strings.TrimSpace(input.Description), now)
		switch {
		case errors.Is(err, service.ErrEmptyDraft):
			fail(c, 422, "AI_EMPTY_DRAFT", "هیچ مقدار قابل استفاده‌ای پیدا نشد. فرم را دستی تکمیل کنید.")
		case errors.Is(err, service.ErrAIDisabled):
			fail(c, 503, "AI_DISABLED", "دستیار تنظیم نشده است. فرم را دستی تکمیل کنید.")
		case errors.Is(err, context.DeadlineExceeded):
			fail(c, 504, "AI_TIMEOUT", "زمان پاسخ دستیار تمام شد. فرم را دستی تکمیل کنید.")
		case err != nil:
			fail(c, 502, "AI_UNAVAILABLE", "دریافت پیش‌نویس معتبر ممکن نشد. فرم را دستی تکمیل کنید.")
		default:
			ok(c, draft)
		}
	}
}
