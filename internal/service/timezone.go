package service

import "time"

var TehranLocation = mustLoadTehran()

func mustLoadTehran() *time.Location {
	loc, err := time.LoadLocation("Asia/Tehran")
	if err != nil {
		return time.FixedZone("Asia/Tehran", 3*60*60+30*60)
	}
	return loc
}

func NowTehran() time.Time { return time.Now().In(TehranLocation) }

func ParseTripTime(input string) (time.Time, error) {
	if input == "" {
		return time.Time{}, ErrMissingTime
	}
	if t, err := time.Parse(time.RFC3339, input); err == nil {
		return t.UTC(), nil
	}
	layouts := []string{
		"2006-01-02T15:04",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04",
		"2006-01-02 15:04:05",
	}
	var lastErr error
	for _, layout := range layouts {
		t, err := time.ParseInLocation(layout, input, TehranLocation)
		if err == nil {
			return t.UTC(), nil
		}
		lastErr = err
	}
	return time.Time{}, lastErr
}

func FormatTehranRFC3339(t time.Time) string {
	return t.UTC().In(TehranLocation).Format(time.RFC3339)
}

type timeError string

func (e timeError) Error() string { return string(e) }

const ErrMissingTime timeError = "missing time"
