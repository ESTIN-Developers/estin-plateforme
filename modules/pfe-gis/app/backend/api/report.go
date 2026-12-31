package api

import (
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"

	"gis-estin/pfe/pfe"
)

func reportFilter(c *gin.Context) pfe.ReportFilter {
	return pfe.ReportFilter{Program: c.Query("program"), Specialty: c.Query("specialty"), Group: c.Query("group"), TeacherID: c.Query("teacher")}
}

// reportExcel sends the report as an Excel file. It uses the same filters and
// the same Service method as the screen, so both have the same rows (US-18).
func reportExcel(svc *pfe.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		report, err := svc.Report(user(c), reportFilter(c))
		if err != nil {
			fail(c, err)
			return
		}
		file, err := excelOf(report.Rows)
		if err != nil {
			fail(c, err)
			return
		}
		defer file.Close()
		c.Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
		c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="pfe-assignments-%s.xlsx"`, time.Now().Format(time.DateOnly)))
		c.Status(http.StatusOK)
		_ = file.Write(c.Writer)
	}
}

var statusText = map[pfe.ReportStatus]string{pfe.ReportAssigned: "Assigned", pfe.ReportPending: "Pending", pfe.ReportUnassigned: "Unassigned"}

func excelOf(rows []pfe.ReportRow) (*excelize.File, error) {
	const sheet = "Assignments"
	f := excelize.NewFile()
	table := [][]any{{"Student", "Student ID", "Program", "Specialty", "Group", "Subject", "Supervisor", "Assigned on", "Status"}}
	for _, r := range rows {
		var supervisor, date any
		if r.Supervisor != nil {
			supervisor = r.Supervisor.Name
		}
		if r.AssignedAt != nil {
			y, m, d := r.AssignedAt.Date()
			date = time.Date(y, m, d, 0, 0, 0, 0, time.UTC) // the day only, as on the screen
		}
		table = append(table, []any{r.Student.Name, r.Student.StudentID, r.Student.Program, r.Student.Specialty, r.Student.Group, r.Subject, supervisor, date, statusText[r.Status]})
	}

	bold, err := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Bold: true, Color: "FFFFFF"},
		Fill: excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{"0F2A5F"}},
	})
	if err != nil {
		return nil, err
	}
	dateFormat := "dd/mm/yyyy"
	day, err := f.NewStyle(&excelize.Style{CustomNumFmt: &dateFormat})
	if err != nil {
		return nil, err
	}

	steps := []func() error{
		func() error { return f.SetSheetName("Sheet1", sheet) },
		func() error { return f.SetColWidth(sheet, "A", "I", 16) },
		func() error { return f.SetColWidth(sheet, "D", "D", 24) },
		func() error { return f.SetColWidth(sheet, "F", "F", 46) },
		func() error {
			for i := range table {
				if err := f.SetSheetRow(sheet, fmt.Sprintf("A%d", i+1), &table[i]); err != nil {
					return err
				}
			}
			return nil
		},
		func() error { return f.SetCellStyle(sheet, "A1", "I1", bold) },
		func() error {
			if len(rows) == 0 {
				return nil
			}
			return f.SetCellStyle(sheet, "H2", fmt.Sprintf("H%d", len(table)), day)
		},
		func() error { return f.AutoFilter(sheet, fmt.Sprintf("A1:I%d", len(table)), nil) },
		func() error {
			return f.SetPanes(sheet, &excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})
		},
	}
	for _, step := range steps {
		if err := step(); err != nil {
			return nil, err
		}
	}
	return f, nil
}
