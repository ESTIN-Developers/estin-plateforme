package api

import (
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/pfe"
)

// fileRoutes adds the PFE files (US-19 → US-21) and the defenses (US-24, 25, 28).
func fileRoutes(auth *gin.RouterGroup, svc *pfe.Service) {
	auth.GET("/files", func(c *gin.Context) { reply(c, http.StatusOK)(svc.Files(user(c), pfe.FileState(c.Query("state")))) })
	auth.POST("/files/:id/documents", withID(func(c *gin.Context, id int) {
		if name, content, ok := uploaded(c); ok {
			reply(c, http.StatusCreated)(svc.UploadDocument(user(c), id, pfe.DocumentType(c.PostForm("type")), name, content))
		}
	}))
	auth.GET("/documents/:id", withID(func(c *gin.Context, id int) {
		doc, content, err := svc.OpenDocument(user(c), id)
		if err != nil {
			fail(c, err)
			return
		}
		c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": doc.FileName}))
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Cache-Control", "no-store")
		c.Data(http.StatusOK, "application/pdf", content)
	}))

	auth.GET("/admin/files/:id/defense", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.DefenseForm(user(c), id)) }))
	auth.POST("/admin/defenses/check", func(c *gin.Context) {
		var in pfe.DefenseInput
		if bind(c, &in) {
			reply(c, http.StatusOK)(svc.CheckDefense(user(c), in))
		}
	})
	auth.POST("/admin/defenses", func(c *gin.Context) {
		var in pfe.DefenseInput
		if bind(c, &in) {
			reply(c, http.StatusCreated)(svc.ScheduleDefense(user(c), in))
		}
	})
	auth.GET("/defenses", func(c *gin.Context) { reply(c, http.StatusOK)(svc.Defenses(user(c))) })
	auth.POST("/defenses/:id/hold", withID(func(c *gin.Context, id int) { reply(c, http.StatusOK)(svc.HoldDefense(user(c), id)) }))
	auth.POST("/defenses/:id/report", withID(func(c *gin.Context, id int) {
		if name, content, ok := uploaded(c); ok {
			reply(c, http.StatusCreated)(svc.UploadReport(user(c), id, name, content))
		}
	}))
}

// uploaded reads the "file" of a form. It stops reading soon after the limit,
// so a huge file cannot fill the memory; the Service gives the exact answer.
func uploaded(c *gin.Context) (string, []byte, bool) {
	const formParts = 64 << 10 // the other fields and separators of the form
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, pfe.MaxDocumentSize+formParts)
	header, err := c.FormFile("file")
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		fail(c, &pfe.Error{Kind: pfe.KindInvalid, Code: "FILE_TOO_LARGE", Message: "This file is over 10 MB. Upload a smaller PDF"})
		return "", nil, false
	}
	if err != nil {
		fail(c, &pfe.Error{Kind: pfe.KindInvalid, Code: "VALIDATION", Message: "Choose a PDF file"})
		return "", nil, false
	}
	f, err := header.Open()
	if err != nil {
		fail(c, err)
		return "", nil, false
	}
	defer f.Close()
	content, err := io.ReadAll(f)
	if err != nil {
		fail(c, err)
		return "", nil, false
	}
	return header.Filename, content, true
}
