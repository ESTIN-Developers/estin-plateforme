package api_test

import (
	"bytes"
	"fmt"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"gis-estin/pfe/demo"
	"gis-estin/pfe/pfe"
)

// send uploads a file, as a browser form does.
func (c *client) send(path, typ, name string, content []byte) *httptest.ResponseRecorder {
	c.t.Helper()
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	_ = w.WriteField("type", typ)
	if name != "" {
		part, _ := w.CreateFormFile("file", name)
		_, _ = part.Write(content)
	}
	w.Close()
	req := httptest.NewRequest("POST", path, &body)
	req.Header.Set("Content-Type", w.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+c.token)
	rec := httptest.NewRecorder()
	c.h.ServeHTTP(rec, req)
	return rec
}

// From the held defense of the demo to its report, over HTTP.
func TestDefenseReportOverHTTP(t *testing.T) {
	h := newServer(t, true)
	president, student, stranger := signIn(t, h, "k.benali@estin.dz"), signIn(t, h, "n.cherif@estin.dz"), signIn(t, h, "a.mansouri@estin.dz")

	var defenses []pfe.Defense
	if code := president.do("GET", "/api/defenses", nil, &defenses); code != http.StatusOK || len(defenses) != 1 || !defenses[0].CanHold {
		t.Fatalf("status %d, %+v", code, defenses)
	}
	path := fmt.Sprintf("/api/defenses/%d", defenses[0].ID)
	if code := president.do("POST", path+"/hold", nil, nil); code != http.StatusOK {
		t.Fatalf("hold: %d", code)
	}
	content := demo.PDF("Report")
	if rec := president.send(path+"/report", "", "rapport final é.pdf", content); rec.Code != http.StatusCreated {
		t.Fatalf("report: %d %s", rec.Code, rec.Body)
	}

	var mine pfe.MyPFE
	student.do("GET", "/api/student/pfe", nil, &mine)
	report := mine.File.Documents[len(mine.File.Documents)-1]
	open := func(c *client) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", fmt.Sprintf("/api/documents/%d", report.ID), nil)
		req.Header.Set("Authorization", "Bearer "+c.token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	rec := open(student)
	_, params, _ := mime.ParseMediaType(rec.Header().Get("Content-Disposition"))
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), content) || rec.Header().Get("Content-Type") != "application/pdf" || params["filename"] != "rapport final é.pdf" {
		t.Errorf("status %d, headers %v", rec.Code, rec.Header())
	}
	if rec := open(stranger); rec.Code != http.StatusForbidden {
		t.Errorf("a stranger gets %d", rec.Code)
	}
}

func TestUploadLimitsOverHTTP(t *testing.T) {
	h := newServer(t, true)
	admin, teacher := signIn(t, h, "admin.pfe@estin.dz"), signIn(t, h, "k.benali@estin.dz")
	var apps struct{ Applications []pfe.Application }
	var subjects struct{ Subjects []pfe.Subject }
	teacher.do("GET", "/api/teacher/subjects", nil, &subjects)
	for _, s := range subjects.Subjects { // assign the accepted student of the demo
		teacher.do("GET", fmt.Sprintf("/api/teacher/subjects/%d/applications", s.ID), nil, &apps)
		for _, a := range apps.Applications {
			if a.Status == pfe.ApplicationAccepted {
				teacher.do("POST", fmt.Sprintf("/api/teacher/applications/%d/assign", a.ID), nil, nil)
			}
		}
	}
	var files []pfe.File
	if code := teacher.do("GET", "/api/files", nil, &files); code != http.StatusOK || len(files) != 1 {
		t.Fatalf("status %d, %d files", code, len(files))
	}
	path := fmt.Sprintf("/api/files/%d/documents", files[0].AssignmentID)
	for name, x := range map[string]struct {
		file    string
		content []byte
		code    string
	}{
		"over 10 MB":     {"a.pdf", append(demo.PDF("x"), make([]byte, pfe.MaxDocumentSize)...), "FILE_TOO_LARGE"},
		"far over 10 MB": {"a.pdf", make([]byte, 2*pfe.MaxDocumentSize), "FILE_TOO_LARGE"},
		"not a PDF":      {"a.pdf", []byte("hello"), "NOT_A_PDF"},
		"no file":        {"", nil, "VALIDATION"},
	} {
		if rec := teacher.send(path, "AUTHORIZATION", x.file, x.content); rec.Code != http.StatusBadRequest || !bytes.Contains(rec.Body.Bytes(), []byte(x.code)) {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body)
		}
	}
	if rec := teacher.send(path, "AUTHORIZATION", "a.pdf", demo.PDF("x")); rec.Code != http.StatusCreated {
		t.Errorf("a good PDF: %d %s", rec.Code, rec.Body)
	}

	if code := admin.do("GET", "/api/files?state=incomplete", nil, &files); code != http.StatusOK || len(files) != 1 {
		t.Errorf("status %d, %d incomplete files", code, len(files))
	}
	id := files[0].AssignmentID
	var form pfe.DefenseForm
	if code := admin.do("GET", fmt.Sprintf("/api/admin/files/%d/defense", id), nil, &form); code != http.StatusOK || len(form.Rooms) == 0 {
		t.Errorf("form: %d %+v", code, form)
	}
	var check pfe.DefenseCheck
	if code := admin.do("POST", "/api/admin/defenses/check", pfe.DefenseInput{AssignmentID: id}, &check); code != http.StatusOK || check.OK {
		t.Errorf("check: %d %+v", code, check)
	}
	var e apiError
	if code := admin.do("POST", "/api/admin/defenses", pfe.DefenseInput{AssignmentID: id}, &e); code != http.StatusConflict || e.Error != "FILE_INCOMPLETE" {
		t.Errorf("schedule: %d %+v", code, e)
	}
}
