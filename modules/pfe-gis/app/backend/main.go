package main

import (
	"flag"
	"log"
	"os"
	"path/filepath"

	"github.com/gin-gonic/gin"

	"gis-estin/pfe/api"
	"gis-estin/pfe/demo"
	"gis-estin/pfe/google"
	"gis-estin/pfe/pfe"
	"gis-estin/pfe/platform"
)

func main() {
	reset := flag.Bool("reset", false, "delete the database first, to start again from the demo data")
	flag.Parse()
	port := env("PORT", "8080")
	if os.Getenv("GIN_MODE") == "" {
		gin.SetMode(gin.ReleaseMode)
	}
	cfg := api.Config{StaticDir: env("STATIC_DIR", "../frontend/dist"), DemoAccounts: env("DEMO_ACCOUNTS", "true") == "true"}
	school, err := google.Load(env("GOOGLE_CONFIG", "data/google.json"))
	if err != nil {
		log.Fatal(err)
	}
	var people []pfe.User
	if school != nil {
		people, cfg.DemoPeople = school.Users, school.Demo
		cfg.GoogleClientID, cfg.Google = school.ClientID, google.NewVerifier(school.ClientID)
		log.Printf("Sign in with Google is on (%d accounts)", len(people))
	} else if !cfg.DemoAccounts {
		log.Fatal("nobody could sign in: DEMO_ACCOUNTS is false and Google is not set up")
	}
	if issuer := env("PLATFORM_ISSUER", ""); issuer != "" {
		if school == nil {
			log.Fatal("PLATFORM_ISSUER is set, but the list of people is missing: see GOOGLE_CONFIG")
		}
		client, err := platform.New(issuer, env("PLATFORM_CLIENT_ID", "pfe-gis"), env("SITE_URL", "http://localhost:"+port))
		if err != nil {
			log.Fatal(err)
		}
		cfg.Platform = client
		log.Printf("Sign in with the ESTIN platform is on (%s)", issuer)
	}
	svc, err := open(env("DB_PATH", "data/pfe.db"), *reset, people)
	if err != nil {
		log.Fatal(err)
	}
	defer svc.Close()
	r := api.New(svc, cfg)
	log.Printf("PFE module on http://localhost:%s", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatal(err)
	}
}

// open opens the database file, and creates it at the first start.
func open(path string, reset bool, people []pfe.User) (*pfe.Service, error) {
	if reset {
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			return nil, err // for example, another server is still using the file
		}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	if env("DEMO_DATA", "true") == "true" {
		return demo.New(people, pfe.WithDatabase(path))
	}
	return pfe.New(append(demo.Users(), people...), pfe.WithDatabase(path))
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
