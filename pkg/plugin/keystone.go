package plugin

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gnocchixyz/grafana-gnocchi-datasource/pkg/models"
)

// keystoneToken is a cached entry for one datasource UID.
type keystoneToken struct {
	token      string
	gnocchiURL string
	expiresAt  time.Time
}

// tokenCache is a process-wide cache keyed by datasource UID. The Datasource
// instance owns one entry; we use sync.Map so refresh-on-401 and concurrent
// queries don't race.
type tokenCache struct {
	m sync.Map
}

func (c *tokenCache) get(uid string) (keystoneToken, bool) {
	v, ok := c.m.Load(uid)
	if !ok {
		return keystoneToken{}, false
	}
	tok := v.(keystoneToken)
	if time.Now().After(tok.expiresAt) {
		return keystoneToken{}, false
	}
	return tok, true
}

func (c *tokenCache) set(uid string, tok keystoneToken) {
	c.m.Store(uid, tok)
}

func (c *tokenCache) clear(uid string) {
	c.m.Delete(uid)
}

// authenticate issues a v3 password token request to Keystone, then walks the
// service catalog to discover the public Gnocchi endpoint.
func authenticate(ctx context.Context, client *http.Client, settings *models.PluginSettings) (keystoneToken, error) {
	if settings.URL == "" {
		return keystoneToken{}, fmt.Errorf("keystone URL is empty (set the URL field in the datasource config)")
	}
	if settings.Username == "" || settings.Project == "" {
		return keystoneToken{}, fmt.Errorf("keystone username and project are required")
	}
	if settings.Secrets == nil || settings.Secrets.Password == "" {
		return keystoneToken{}, fmt.Errorf("keystone password is missing (re-enter it in the datasource config)")
	}

	body := map[string]any{
		"auth": map[string]any{
			"identity": map[string]any{
				"methods": []string{"password"},
				"password": map[string]any{
					"user": map[string]any{
						"name":     settings.Username,
						"password": settings.Secrets.Password,
						"domain":   map[string]any{"id": settings.Domain},
					},
				},
			},
			"scope": map[string]any{
				"project": map[string]any{
					"name":   settings.Project,
					"domain": map[string]any{"id": settings.Domain},
				},
			},
		},
	}
	buf, err := json.Marshal(body)
	if err != nil {
		return keystoneToken{}, fmt.Errorf("marshal auth body: %w", err)
	}

	url := strings.TrimRight(settings.URL, "/") + "/v3/auth/tokens"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(buf))
	if err != nil {
		return keystoneToken{}, fmt.Errorf("build keystone request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return keystoneToken{}, fmt.Errorf("keystone unreachable: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return keystoneToken{}, fmt.Errorf("keystone auth failed: %d %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	token := resp.Header.Get("X-Subject-Token")
	if token == "" {
		return keystoneToken{}, fmt.Errorf("keystone did not return X-Subject-Token")
	}

	gnocchiURL, err := extractGnocchiEndpoint(respBody, settings.Region)
	if err != nil {
		return keystoneToken{}, err
	}

	expiresAt := parseKeystoneExpiry(respBody)
	return keystoneToken{
		token:      token,
		gnocchiURL: gnocchiURL,
		expiresAt:  expiresAt,
	}, nil
}

type catalogResponse struct {
	Token struct {
		ExpiresAt string `json:"expires_at"`
		Catalog   []struct {
			Type      string `json:"type"`
			Endpoints []struct {
				Interface string `json:"interface"`
				Region    string `json:"region"`
				RegionID  string `json:"region_id"`
				URL       string `json:"url"`
			} `json:"endpoints"`
		} `json:"catalog"`
	} `json:"token"`
}

// extractGnocchiEndpoint walks the Keystone service catalog and returns the
// public 'metric' endpoint URL. When region is non-empty, only endpoints whose
// `region` or `region_id` field matches are considered; otherwise the first
// public endpoint wins. The error message lists available regions when the
// requested one isn't found, to make misconfiguration easy to diagnose.
func extractGnocchiEndpoint(body []byte, region string) (string, error) {
	var c catalogResponse
	if err := json.Unmarshal(body, &c); err != nil {
		return "", fmt.Errorf("decode keystone catalog: %w", err)
	}
	region = strings.TrimSpace(region)

	var available []string
	for _, svc := range c.Token.Catalog {
		if svc.Type != "metric" {
			continue
		}
		for _, ep := range svc.Endpoints {
			if ep.Interface != "public" || ep.URL == "" {
				continue
			}
			if region == "" {
				return strings.TrimRight(ep.URL, "/"), nil
			}
			if ep.Region == region || ep.RegionID == region {
				return strings.TrimRight(ep.URL, "/"), nil
			}
			label := ep.Region
			if label == "" {
				label = ep.RegionID
			}
			if label != "" {
				available = append(available, label)
			}
		}
	}
	if region != "" && len(available) > 0 {
		return "", fmt.Errorf("no public 'metric' endpoint found in region %q (available: %s)", region, strings.Join(available, ", "))
	}
	return "", fmt.Errorf("no public 'metric' endpoint found in Keystone catalog")
}

func parseKeystoneExpiry(body []byte) time.Time {
	var c catalogResponse
	if err := json.Unmarshal(body, &c); err != nil {
		return time.Now().Add(30 * time.Minute)
	}
	if c.Token.ExpiresAt == "" {
		return time.Now().Add(30 * time.Minute)
	}
	t, err := time.Parse(time.RFC3339, c.Token.ExpiresAt)
	if err != nil {
		return time.Now().Add(30 * time.Minute)
	}
	// Refresh a minute before the server-side expiry to avoid mid-request 401s.
	return t.Add(-1 * time.Minute)
}
