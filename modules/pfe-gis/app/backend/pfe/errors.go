package pfe

import (
	"errors"
	"fmt"
)

// Kind classifies a business error. The HTTP adapter maps each kind to a status code.
type Kind int

const (
	KindInvalid      Kind = iota + 1 // input is missing or malformed (400)
	KindUnauthorized                 // no valid identity (401)
	KindForbidden                    // identity lacks the right (403)
	KindNotFound                     // resource does not exist or is hidden (404)
	KindConflict                     // a business rule forbids the action now (409)
)

// Error is returned by every Service method that refuses an action.
type Error struct {
	Kind    Kind
	Code    string            // stable machine code, e.g. "MAX_SUBJECTS"
	Message string            // human message, shown in the UI
	Details map[string]string // per-field messages for KindInvalid
}

func (e *Error) Error() string { return fmt.Sprintf("%s: %s", e.Code, e.Message) }

// AsError extracts a *Error from err, if there is one.
func AsError(err error) (*Error, bool) {
	var e *Error
	ok := errors.As(err, &e)
	return e, ok
}

func invalid(code, msg string, details map[string]string) error {
	return &Error{Kind: KindInvalid, Code: code, Message: msg, Details: details}
}
func unauthorized(msg string) error {
	return &Error{Kind: KindUnauthorized, Code: "UNAUTHORIZED", Message: msg}
}
func forbidden(msg string) error { return &Error{Kind: KindForbidden, Code: "FORBIDDEN", Message: msg} }
func notFound(what string) error {
	return &Error{Kind: KindNotFound, Code: "NOT_FOUND", Message: what + " not found"}
}
func conflict(code, msg string) error { return &Error{Kind: KindConflict, Code: code, Message: msg} }
