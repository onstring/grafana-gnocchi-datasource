package plugin

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/gnocchixyz/grafana-gnocchi-datasource/pkg/models"
	"github.com/grafana/grafana-plugin-sdk-go/backend"
	"github.com/grafana/grafana-plugin-sdk-go/backend/resource/httpadapter"
)

// registerRoutes wires CallResource paths onto a ServeMux. The frontend
// uses this.getResource('v1/...') and this.postResource('v1/...', body)
// from @grafana/data's DataSourceApi to reach these routes via
// /api/datasources/uid/<uid>/resources/<path>. Grafana forwards the call
// to the Go process; the catch-all below authenticates against Keystone
// and forwards to Gnocchi server-side.
//
// This is the "hybrid proxy" pattern: query construction and response
// parsing stay in the TypeScript frontend (preserving battle-tested
// logic); the backend owns auth + transport so the browser only ever
// talks to Grafana on the same origin.
func (d *Datasource) registerRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/v1/", d.handleGnocchiProxy)
}

// handleGnocchiProxy mirrors any /v1/* path to the upstream Gnocchi API.
// Query string and request body are forwarded verbatim. The status and
// response body from Gnocchi are returned unmodified — the frontend's
// existing parsing code already handles the response shapes.
func (d *Datasource) handleGnocchiProxy(w http.ResponseWriter, req *http.Request) {
	pCtx := httpadapter.PluginConfigFromContext(req.Context())
	settings, err := d.settingsFromContext(pCtx)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}

	// Strip the leading slash so the path becomes "v1/...".
	path := strings.TrimPrefix(req.URL.Path, "/")
	if req.URL.RawQuery != "" {
		path = path + "?" + req.URL.RawQuery
	}

	var body []byte
	if req.Body != nil && req.Method != http.MethodGet {
		body, err = io.ReadAll(req.Body)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "read request body: "+err.Error())
			return
		}
	}

	status, respBody, err := d.gnocchi.do(req.Context(), req.Method, path, body, settings)
	if err != nil {
		writeJSONError(w, http.StatusBadGateway, err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(respBody)
}

func (d *Datasource) settingsFromContext(pCtx backend.PluginContext) (*models.PluginSettings, error) {
	if pCtx.DataSourceInstanceSettings == nil {
		return nil, errMissingInstanceSettings
	}
	return models.LoadPluginSettings(*pCtx.DataSourceInstanceSettings)
}

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
