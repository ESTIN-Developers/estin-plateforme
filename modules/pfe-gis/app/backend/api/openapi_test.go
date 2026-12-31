package api_test

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/api"
	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

// TestOpenAPIMatchesRoutes fails when a route is added, removed or renamed
// without updating the contract (contracts/openapi.yaml), or the other way round.
func TestOpenAPIMatchesRoutes(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	pathLine := regexp.MustCompile(`^  (/\S*):$`)
	methodLine := regexp.MustCompile(`^    (get|post|put|delete):$`)
	var documented []string
	path := ""
	for line := range strings.Lines(string(raw)) {
		line = strings.TrimRight(line, "\r\n")
		if m := pathLine.FindStringSubmatch(line); m != nil {
			path = m[1]
		} else if m := methodLine.FindStringSubmatch(line); m != nil {
			documented = append(documented, strings.ToUpper(m[1])+" "+path)
		}
	}

	gin.SetMode(gin.TestMode)
	var served []string
	svc, err := pfe.New(demo.Users())
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	for _, r := range api.New(svc, api.Config{}).Routes() {
		served = append(served, r.Method+" "+strings.ReplaceAll(r.Path, ":id", "{id}"))
	}

	for _, r := range served {
		if !slices.Contains(documented, r) {
			t.Errorf("%s is served but missing from openapi.yaml", r)
		}
	}
	for _, r := range documented {
		if !slices.Contains(served, r) {
			t.Errorf("%s is in openapi.yaml but not served", r)
		}
	}
}
