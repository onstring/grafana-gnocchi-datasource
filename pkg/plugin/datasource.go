package plugin

import (
	"context"
	"errors"
	"net/http"

	"github.com/gnocchixyz/grafana-gnocchi-datasource/pkg/models"
	"github.com/grafana/grafana-plugin-sdk-go/backend"
	"github.com/grafana/grafana-plugin-sdk-go/backend/httpclient"
	"github.com/grafana/grafana-plugin-sdk-go/backend/instancemgmt"
	"github.com/grafana/grafana-plugin-sdk-go/backend/resource/httpadapter"
)

// Compile-time interface assertions. If the SDK contract changes these stop the
// build instead of returning "not implemented" at runtime.
var (
	_ backend.QueryDataHandler      = (*Datasource)(nil)
	_ backend.CheckHealthHandler    = (*Datasource)(nil)
	_ backend.CallResourceHandler   = (*Datasource)(nil)
	_ instancemgmt.InstanceDisposer = (*Datasource)(nil)
)

var errMissingInstanceSettings = errors.New("plugin context is missing DataSourceInstanceSettings")

// Datasource owns the Keystone token cache and Gnocchi HTTP client for one
// Grafana datasource instance (one row in the data_source table).
type Datasource struct {
	uid     string
	gnocchi *gnocchiClient
	backend.CallResourceHandler
}

// NewDatasource is the factory passed to datasource.Manage. The SDK calls it
// once per datasource instance and again whenever the settings change.
func NewDatasource(_ context.Context, settings backend.DataSourceInstanceSettings) (instancemgmt.Instance, error) {
	opts, err := settings.HTTPClientOptions(context.Background())
	if err != nil {
		return nil, err
	}
	httpClient, err := httpclient.New(opts)
	if err != nil {
		return nil, err
	}

	ds := &Datasource{
		uid:     settings.UID,
		gnocchi: newGnocchiClient(httpClient),
	}

	mux := http.NewServeMux()
	ds.registerRoutes(mux)
	ds.CallResourceHandler = httpadapter.New(mux)

	return ds, nil
}

// Dispose drops the cached Keystone token for this datasource instance so a
// settings change (e.g. password rotation) takes effect immediately.
func (d *Datasource) Dispose() {
	if d.gnocchi != nil {
		d.gnocchi.cache.clear(d.uid)
	}
}

// QueryData is a stub for PR1. The TypeScript frontend still owns dashboard
// queries via the existing getBackendSrv().fetch path. PR2 will port the
// response→DataFrame conversion from src/datasource.ts and route queries here.
func (d *Datasource) QueryData(_ context.Context, req *backend.QueryDataRequest) (*backend.QueryDataResponse, error) {
	resp := backend.NewQueryDataResponse()
	for _, q := range req.Queries {
		resp.Responses[q.RefID] = backend.DataResponse{
			Error: errors.New("backend QueryData not yet wired up — frontend still uses TS HTTP path (PR2)"),
		}
	}
	return resp, nil
}

// CheckHealth probes Gnocchi via Keystone using the same /v1/resource endpoint
// that the legacy TypeScript testDatasource() hit. The frontend still calls
// the TS testDatasource override in PR1, but Grafana's own health check route
// (/api/datasources/uid/<uid>/health) exercises this implementation.
func (d *Datasource) CheckHealth(ctx context.Context, req *backend.CheckHealthRequest) (*backend.CheckHealthResult, error) {
	if req.PluginContext.DataSourceInstanceSettings == nil {
		return errHealth("missing instance settings"), nil
	}
	settings, err := models.LoadPluginSettings(*req.PluginContext.DataSourceInstanceSettings)
	if err != nil {
		return errHealth("unable to load settings: " + err.Error()), nil
	}
	if settings.Secrets == nil || settings.Secrets.Password == "" {
		return errHealth("Keystone password is missing"), nil
	}

	status, body, err := d.gnocchi.do(ctx, http.MethodGet, "v1/resource", nil, settings)
	if err != nil {
		return errHealth(err.Error()), nil
	}
	if status < 200 || status >= 300 {
		return errHealth("Gnocchi returned " + http.StatusText(status) + ": " + truncate(string(body), 256)), nil
	}
	return &backend.CheckHealthResult{
		Status:  backend.HealthStatusOk,
		Message: "Data source is working",
	}, nil
}

func errHealth(msg string) *backend.CheckHealthResult {
	return &backend.CheckHealthResult{
		Status:  backend.HealthStatusError,
		Message: msg,
	}
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}
