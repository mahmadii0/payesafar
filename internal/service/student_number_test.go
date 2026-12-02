package service

import "testing"

func TestValidateStudentNumberValidAndNormalizesDigits(t *testing.T) {
	got, err := ValidateStudentNumber("05111055373005")
	if err != nil {
		t.Fatalf("valid example rejected: %v", err)
	}
	if got != "05111055373005" {
		t.Fatalf("leading zeros not preserved: %q", got)
	}
	got, err = ValidateStudentNumber("۰۵۱۱۱۰۵۵۳۷۳۰۰۵")
	if err != nil {
		t.Fatalf("persian digits rejected: %v", err)
	}
	if got != "05111055373005" {
		t.Fatalf("persian digits not normalized: %q", got)
	}
	got, err = ValidateStudentNumber("٠٥١١١٠٥٥٣٧٣٠٠٥")
	if err != nil || got != "05111055373005" {
		t.Fatalf("arabic digits failed: %q %v", got, err)
	}
}

func TestValidateStudentNumberInvalid(t *testing.T) {
	cases := []string{
		"5111055373005",   // short
		"005111055373005", // long
		"0511105537300x",  // non-digit
		"05311055373005",  // invalid semester
		"05151055373005",  // invalid degree
		"05112055373005",  // invalid shift
	}
	for _, tc := range cases {
		if got, err := ValidateStudentNumber(tc); err == nil {
			t.Fatalf("%q unexpectedly valid as %q", tc, got)
		}
	}
}
