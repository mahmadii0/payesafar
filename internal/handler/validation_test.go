package handler

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"payesafar/internal/model"
)

func TestValidateTripRules(t *testing.T) {
	future := time.Now().UTC().Add(time.Hour)
	validInter := model.Trip{Type: "inter_city", Role: "driver", DestinationCity: "Tehran", DepartureAt: future, MaxCompanions: 2}
	if msg := validateTrip(&validInter); msg != "" {
		t.Fatalf("valid inter-city trip rejected: %s", msg)
	}
	validIntra := model.Trip{Type: "intra_city", Role: "passenger", DestinationText: "Airport", DepartureAt: future, MaxCompanions: 1}
	if msg := validateTrip(&validIntra); msg != "" {
		t.Fatalf("valid intra-city trip rejected: %s", msg)
	}
	cases := []model.Trip{
		{Type: "bad", Role: "driver", DestinationCity: "X", DepartureAt: future, MaxCompanions: 1},
		{Type: "inter_city", Role: "pilot", DestinationCity: "X", DepartureAt: future, MaxCompanions: 1},
		{Type: "inter_city", Role: "driver", DepartureAt: future, MaxCompanions: 1},
		{Type: "intra_city", Role: "driver", DepartureAt: future, MaxCompanions: 1},
		{Type: "inter_city", Role: "driver", DestinationCity: "X", DepartureAt: time.Now().UTC().Add(-time.Hour), MaxCompanions: 1},
		{Type: "inter_city", Role: "driver", DestinationCity: "X", DepartureAt: future, MaxCompanions: 0},
	}
	for i := range cases {
		if msg := validateTrip(&cases[i]); msg == "" {
			t.Fatalf("case %d should be invalid", i)
		}
	}
}

func TestParseTimeInputRequiresRFC3339AndStoresUTC(t *testing.T) {
	got, err := parseTimeInput("2027-01-02T15:04:05+03:30")
	if err != nil {
		t.Fatal(err)
	}
	if got.Location() != time.UTC {
		t.Fatalf("expected UTC location, got %v", got.Location())
	}
	if got.Format(time.RFC3339) != "2027-01-02T11:34:05Z" {
		t.Fatalf("unexpected UTC conversion: %s", got.Format(time.RFC3339))
	}
	if got, err := parseTimeInput("2027-01-02 15:04:05"); err != nil || got.Format(time.RFC3339) != "2027-01-02T11:34:05Z" {
		t.Fatalf("expected Tehran local timestamp to parse, got %s %v", got.Format(time.RFC3339), err)
	}
}

func TestPublicResponsesDoNotExposePhone(t *testing.T) {
	sn := "05111055373005"
	u := model.User{ID: 7, Name: "Alice", Email: "alice@example.edu", Phone: "secret-phone", StudentNumber: &sn}
	pub := publicUser(u)
	if _, ok := pub["phone"]; ok {
		t.Fatal("public user leaked phone")
	}
	if _, ok := pub["student_number"]; ok {
		t.Fatal("public user leaked student number")
	}
	own := ownUser(u)
	if own["phone"] != "secret-phone" {
		t.Fatal("own user should include phone")
	}
	trip := model.Trip{ID: 1, OwnerID: u.ID, Owner: u, Type: "inter_city", Role: "driver", DestinationCity: "Tehran", DepartureAt: time.Now().UTC().Add(time.Hour), MaxCompanions: 1, Status: "active"}
	resp := tripResponse(trip, 0, nil, true)
	text := toString(resp)
	if strings.Contains(text, "secret-phone") || strings.Contains(text, sn) {
		t.Fatal("trip response leaked private owner fields")
	}
}

func toString(v any) string { return strings.ReplaceAll(fmt.Sprint(v), " ", "") }
