package api_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"gis-estin/pfe/pfe"
)

// US-18 AC3: the Excel file has exactly the rows displayed with the same filters.
func TestReportExcelHasTheDisplayedRows(t *testing.T) {
	h := newServer(t, true)
	admin := signIn(t, h, "admin.pfe@estin.dz")
	for _, query := range []string{"", "?program=ING", "?specialty=Cybersecurity&group=M1", "?teacher=ens-2", "?program=None"} {
		var shown pfe.Report
		if code := admin.do("GET", "/api/admin/report"+query, nil, &shown); code != http.StatusOK {
			t.Fatalf("report%s: %d", query, code)
		}
		if query == "" && len(shown.Rows) != 8 {
			t.Fatalf("demo report: %d rows, want 8", len(shown.Rows))
		}

		req := httptest.NewRequest("GET", "/api/admin/report.xlsx"+query, nil)
		req.Header.Set("Authorization", "Bearer "+admin.token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Disposition"), ".xlsx") {
			t.Fatalf("excel%s: %d %v", query, rec.Code, rec.Header())
		}
		file, err := excelize.OpenReader(rec.Body)
		if err != nil {
			t.Fatal(err)
		}
		rows, err := file.GetRows("Assignments")
		if err != nil {
			t.Fatal(err)
		}
		if len(rows) != len(shown.Rows)+1 {
			t.Fatalf("excel%s: %d rows, the screen has %d", query, len(rows)-1, len(shown.Rows))
		}
		for i, r := range shown.Rows {
			cells := rows[i+1]
			if cells[0] != r.Student.Name || cells[1] != r.Student.StudentID || cells[5] != r.Subject || !strings.EqualFold(cells[8], string(r.Status)) {
				t.Errorf("excel%s row %d: %v, want %+v", query, i+1, cells, r)
			}
			if r.AssignedAt != nil && cells[7] != r.AssignedAt.Format("02/01/2006") {
				t.Errorf("date: %q, want %v", cells[7], r.AssignedAt)
			}
		}
	}
}

func TestReportExcelIsForAdministrators(t *testing.T) {
	h := newServer(t, true)
	if code := signIn(t, h, "k.benali@estin.dz").do("GET", "/api/admin/report.xlsx", nil, nil); code != http.StatusForbidden {
		t.Errorf("teacher: %d, want 403", code)
	}
}
