package plugin

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
)

// TestNewDatasource_Smoke verifies the factory wires CallResource and produces
// an instance whose interfaces compile against the SDK.
func TestNewDatasource_Smoke(t *testing.T) {
	settings := backend.DataSourceInstanceSettings{
		UID:      "test-uid",
		URL:      "http://keystone.example/",
		JSONData: mustJSON(t, map[string]any{"mode": "keystone", "username": "u", "project": "p"}),
		DecryptedSecureJSONData: map[string]string{
			"password": "secret",
		},
	}
	inst, err := NewDatasource(context.Background(), settings)
	if err != nil {
		t.Fatalf("NewDatasource returned error: %v", err)
	}
	ds, ok := inst.(*Datasource)
	if !ok {
		t.Fatalf("NewDatasource returned %T, want *Datasource", inst)
	}
	if ds.CallResourceHandler == nil {
		t.Fatal("CallResourceHandler is nil — registerRoutes did not wire httpadapter")
	}
	if ds.gnocchi == nil {
		t.Fatal("gnocchi client is nil")
	}
}

// TestCheckHealth_MissingPassword asserts the backend short-circuits when no
// password is in secureJsonData rather than attempting a Keystone call.
func TestCheckHealth_MissingPassword(t *testing.T) {
	settings := backend.DataSourceInstanceSettings{
		UID:      "test-uid",
		URL:      "http://keystone.example/",
		JSONData: mustJSON(t, map[string]any{"mode": "keystone", "username": "u", "project": "p"}),
		// DecryptedSecureJSONData intentionally empty.
	}
	inst, err := NewDatasource(context.Background(), settings)
	if err != nil {
		t.Fatalf("NewDatasource returned error: %v", err)
	}
	ds := inst.(*Datasource)

	res, err := ds.CheckHealth(context.Background(), &backend.CheckHealthRequest{
		PluginContext: backend.PluginContext{
			DataSourceInstanceSettings: &settings,
		},
	})
	if err != nil {
		t.Fatalf("CheckHealth returned error: %v", err)
	}
	if res.Status != backend.HealthStatusError {
		t.Fatalf("expected HealthStatusError when password missing, got %v", res.Status)
	}
}

func mustJSON(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal test settings: %v", err)
	}
	return b
}
