package service

import (
	"testing"

	"payesafar/internal/model"
)

func pref(audio string, talk int, smokes, accepts bool, punctual int, style string) model.TravelPreference {
	return model.TravelPreference{Audio: audio, TalkLevel: talk, Smokes: smokes, AcceptsSmoking: accepts, Punctuality: punctual, TravelStyle: style}
}

func TestCompatibilityPerfectSymmetricAndBounded(t *testing.T) {
	a := pref("music", 2, false, false, 3, "planned")
	b := pref("music", 2, false, true, 3, "planned")
	ab := CalculateCompatibility(a, b)
	ba := CalculateCompatibility(b, a)
	if ab.Score != 100 {
		t.Fatalf("expected 100, got %d", ab.Score)
	}
	if ab.Score != ba.Score {
		t.Fatalf("not symmetric: %d vs %d", ab.Score, ba.Score)
	}
	if ab.Score < 0 || ab.Score > 100 {
		t.Fatalf("score out of bounds: %d", ab.Score)
	}
	if len(ab.Reasons) == 0 {
		t.Fatal("expected reasons")
	}
}

func TestCompatibilityPartialAndSmokingWarning(t *testing.T) {
	a := pref("quiet", 1, true, false, 1, "planned")
	b := pref("music", 3, false, false, 3, "relaxed")
	res := CalculateCompatibility(a, b)
	if res.Score != 0 {
		t.Fatalf("expected 0, got %d", res.Score)
	}
	if len(res.Warnings) == 0 {
		t.Fatal("expected smoking warning")
	}
}

func TestCompletePreferences(t *testing.T) {
	p := pref("podcast", 3, false, false, 2, "flexible")
	if !CompletePreferences(&p) {
		t.Fatal("expected complete preferences")
	}
	p.Audio = "radio"
	if CompletePreferences(&p) {
		t.Fatal("expected invalid preferences")
	}
	if CompletePreferences(nil) {
		t.Fatal("nil cannot be complete")
	}
}
