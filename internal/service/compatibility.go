package service

import "payesafar/internal/model"

type CompatibilityResult struct {
	Score    int      `json:"score"`
	Reasons  []string `json:"reasons"`
	Warnings []string `json:"warnings,omitempty"`
}

func CompletePreferences(p *model.TravelPreference) bool {
	if p == nil {
		return false
	}
	return validAudio(p.Audio) && p.TalkLevel >= 1 && p.TalkLevel <= 3 && p.Punctuality >= 1 && p.Punctuality <= 3 && validTravelStyle(p.TravelStyle)
}

func CalculateCompatibility(a, b model.TravelPreference) CompatibilityResult {
	result := CompatibilityResult{Reasons: []string{}, Warnings: []string{}}

	if a.Audio == b.Audio {
		result.Score += 25
		result.Reasons = append(result.Reasons, "Both prefer the same audio environment.")
	} else {
		result.Reasons = append(result.Reasons, "Audio preferences are different.")
	}

	diff := abs(a.TalkLevel - b.TalkLevel)
	if diff == 0 {
		result.Score += 20
		result.Reasons = append(result.Reasons, "Talk preferences match.")
	} else if diff == 1 {
		result.Score += 10
		result.Reasons = append(result.Reasons, "Talk preferences are close.")
	} else {
		result.Reasons = append(result.Reasons, "Talk preferences are far apart.")
	}

	if a.Smokes == b.Smokes {
		result.Score += 25
		result.Reasons = append(result.Reasons, "Smoking preferences match.")
	} else if (!a.Smokes && a.AcceptsSmoking) || (!b.Smokes && b.AcceptsSmoking) {
		result.Score += 15
		result.Reasons = append(result.Reasons, "One person smokes, and the non-smoker accepts smoking.")
	} else {
		result.Reasons = append(result.Reasons, "Smoking preferences may conflict.")
		result.Warnings = append(result.Warnings, "Smoking preferences are incompatible.")
	}

	diff = abs(a.Punctuality - b.Punctuality)
	if diff == 0 {
		result.Score += 20
		result.Reasons = append(result.Reasons, "Punctuality expectations match.")
	} else if diff == 1 {
		result.Score += 10
		result.Reasons = append(result.Reasons, "Punctuality expectations are close.")
	} else {
		result.Reasons = append(result.Reasons, "Punctuality expectations are far apart.")
	}

	if a.TravelStyle == b.TravelStyle {
		result.Score += 10
		result.Reasons = append(result.Reasons, "Travel styles match.")
	} else if a.TravelStyle == "flexible" || b.TravelStyle == "flexible" {
		result.Score += 5
		result.Reasons = append(result.Reasons, "One travel style is flexible.")
	} else {
		result.Reasons = append(result.Reasons, "Travel styles differ.")
	}

	return result
}

func validAudio(v string) bool       { return v == "quiet" || v == "music" || v == "podcast" }
func validTravelStyle(v string) bool { return v == "planned" || v == "flexible" || v == "relaxed" }
func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
