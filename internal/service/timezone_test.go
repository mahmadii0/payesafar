package service

import (
	"testing"
	"time"
)

func TestParseTripTimeTehranLocalAndOffset(t *testing.T) {
	local, err := ParseTripTime("2027-01-02T15:04")
	if err != nil {
		t.Fatal(err)
	}
	if local.Format(time.RFC3339) != "2027-01-02T11:34:00Z" {
		t.Fatalf("unexpected local parse: %s", local.Format(time.RFC3339))
	}
	offset, err := ParseTripTime("2027-01-02T15:04:05+03:30")
	if err != nil {
		t.Fatal(err)
	}
	if offset.Format(time.RFC3339) != "2027-01-02T11:34:05Z" {
		t.Fatalf("unexpected offset parse: %s", offset.Format(time.RFC3339))
	}
	if FormatTehranRFC3339(offset) != "2027-01-02T15:04:05+03:30" {
		t.Fatalf("unexpected Tehran format: %s", FormatTehranRFC3339(offset))
	}
}
