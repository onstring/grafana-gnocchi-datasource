package models

import (
	"encoding/json"
	"fmt"

	"github.com/grafana/grafana-plugin-sdk-go/backend"
)

// PluginSettings is the non-sensitive configuration unmarshaled from the
// datasource's JSONData. Mode is kept for forwards compatibility but the
// backend only supports keystone authentication.
type PluginSettings struct {
	Mode     string                `json:"mode"`
	Project  string                `json:"project"`
	Username string                `json:"username"`
	Domain   string                `json:"domain"`
	// Region narrows the Keystone catalog lookup to a specific region when
	// Keystone exposes multiple Gnocchi endpoints. Empty means "first match".
	Region   string                `json:"region"`
	URL      string                `json:"-"`
	UID      string                `json:"-"`
	Secrets  *SecretPluginSettings `json:"-"`
}

// SecretPluginSettings holds credentials sourced from DecryptedSecureJSONData.
type SecretPluginSettings struct {
	Password string
}

// LoadPluginSettings parses the DataSourceInstanceSettings into a PluginSettings.
func LoadPluginSettings(source backend.DataSourceInstanceSettings) (*PluginSettings, error) {
	settings := PluginSettings{}
	if len(source.JSONData) > 0 {
		if err := json.Unmarshal(source.JSONData, &settings); err != nil {
			return nil, fmt.Errorf("unmarshal PluginSettings: %w", err)
		}
	}

	if settings.Mode == "" {
		settings.Mode = "keystone"
	}
	if settings.Domain == "" {
		settings.Domain = "default"
	}
	settings.URL = source.URL
	settings.UID = source.UID
	settings.Secrets = loadSecretPluginSettings(source.DecryptedSecureJSONData)

	return &settings, nil
}

func loadSecretPluginSettings(source map[string]string) *SecretPluginSettings {
	if source == nil {
		return &SecretPluginSettings{}
	}
	return &SecretPluginSettings{
		Password: source["password"],
	}
}
