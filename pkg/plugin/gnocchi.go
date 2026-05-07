package plugin

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/gnocchixyz/grafana-gnocchi-datasource/pkg/models"
)

// gnocchiClient handles authenticated requests to a Gnocchi API server. It
// wraps Keystone authentication and a per-datasource token cache.
type gnocchiClient struct {
	httpClient *http.Client
	cache      *tokenCache
}

func newGnocchiClient(httpClient *http.Client) *gnocchiClient {
	return &gnocchiClient{
		httpClient: httpClient,
		cache:      &tokenCache{},
	}
}

// do sends a Gnocchi request, authenticating against Keystone first if
// necessary. Returns the HTTP status, response body, and any transport error.
// Callers receive the raw bytes so they can decide how to decode (autocomplete
// returns lists, queries return aggregation arrays, etc).
func (g *gnocchiClient) do(ctx context.Context, method, path string, body []byte, settings *models.PluginSettings) (int, []byte, error) {
	tok, ok := g.cache.get(settings.UID)
	if !ok {
		fresh, err := authenticate(ctx, g.httpClient, settings)
		if err != nil {
			return 0, nil, err
		}
		g.cache.set(settings.UID, fresh)
		tok = fresh
	}

	status, respBody, err := g.send(ctx, method, tok.gnocchiURL, path, body, tok.token)
	if err != nil {
		return 0, nil, err
	}

	// Single retry on 401 — token might have been revoked or expired between
	// cache check and request.
	if status == http.StatusUnauthorized {
		g.cache.clear(settings.UID)
		fresh, err := authenticate(ctx, g.httpClient, settings)
		if err != nil {
			return 0, nil, err
		}
		g.cache.set(settings.UID, fresh)
		return g.send(ctx, method, fresh.gnocchiURL, path, body, fresh.token)
	}

	return status, respBody, nil
}

func (g *gnocchiClient) send(ctx context.Context, method, baseURL, path string, body []byte, token string) (int, []byte, error) {
	url := strings.TrimRight(baseURL, "/") + "/" + strings.TrimLeft(path, "/")

	var reader io.Reader
	if len(body) > 0 {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, reader)
	if err != nil {
		return 0, nil, fmt.Errorf("build gnocchi request: %w", err)
	}
	req.Header.Set("X-Auth-Token", token)
	req.Header.Set("Accept", "application/json")
	if len(body) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := g.httpClient.Do(req)
	if err != nil {
		return 0, nil, fmt.Errorf("gnocchi unreachable: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return resp.StatusCode, nil, fmt.Errorf("read gnocchi response: %w", err)
	}
	return resp.StatusCode, respBody, nil
}
