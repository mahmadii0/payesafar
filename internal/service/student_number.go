package service

import "errors"

var ErrInvalidStudentNumber = errors.New("invalid student number")

func NormalizeDigits(input string) (string, bool) {
	out := make([]rune, 0, len(input))
	changed := false
	for _, r := range input {
		switch {
		case r >= '0' && r <= '9':
			out = append(out, r)
		case r >= '۰' && r <= '۹':
			out = append(out, '0'+(r-'۰'))
			changed = true
		case r >= '٠' && r <= '٩':
			out = append(out, '0'+(r-'٠'))
			changed = true
		default:
			out = append(out, r)
		}
	}
	return string(out), changed
}

func NormalizeStudentNumber(input string) string {
	normalized, _ := NormalizeDigits(input)
	return normalized
}

func ValidateStudentNumber(input string) (string, error) {
	n := NormalizeStudentNumber(input)
	if len(n) != 14 {
		return "", ErrInvalidStudentNumber
	}
	for _, r := range n {
		if r < '0' || r > '9' {
			return "", ErrInvalidStudentNumber
		}
	}
	if n[2] != '1' && n[2] != '2' {
		return "", ErrInvalidStudentNumber
	}
	if n[3] < '1' || n[3] > '4' {
		return "", ErrInvalidStudentNumber
	}
	if n[4] != '0' && n[4] != '1' {
		return "", ErrInvalidStudentNumber
	}
	return n, nil
}
