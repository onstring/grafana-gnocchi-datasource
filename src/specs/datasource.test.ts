import { GnocchiDatasource } from '../datasource';
import { getBackendSrv } from '@grafana/runtime';
import { of, throwError } from 'rxjs';

// ---------------------------------------------------------------------------
// Helpers to build a minimal instanceSettings object
// ---------------------------------------------------------------------------

function makeSettings(overrides: Record<string, any> = {}) {
  return {
    id: 1,
    uid: 'test',
    type: 'gnocchixyz-gnocchi-datasource',
    name: 'Gnocchi',
    url: 'http://gnocchi.local/',
    basicAuth: '',
    withCredentials: false,
    jsonData: {
      mode: 'noauth',
      project: 'admin',
      username: 'admin',
      password: '',
      token: '',
      roles: 'admin',
      domain: 'default',
    },
    ...overrides,
  } as any;
}

// ---------------------------------------------------------------------------
// parseVersion
// ---------------------------------------------------------------------------

describe('parseVersion', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('parses major.minor.fix correctly', () => {
    expect(ds.parseVersion('4.1.1')).toBe(4001001);
    expect(ds.parseVersion('3.0.0')).toBe(3000000);
    expect(ds.parseVersion('10.2.3')).toBe(10002003);
  });

  test('returns 3.1.0 fallback for unparsable version', () => {
    expect(ds.parseVersion('invalid')).toBe(3001000);
  });
});

// ---------------------------------------------------------------------------
// _compute_label
// ---------------------------------------------------------------------------

describe('_compute_label', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('returns resource id when label is empty', () => {
    expect(ds._compute_label('', { id: 'abc-123' }, 'cpu', 'mean')).toBe('abc-123');
  });

  test('returns "no label" when label is empty and resource is null', () => {
    expect(ds._compute_label('', null, 'cpu', 'mean')).toBe('no label');
  });

  test('interpolates $metric and $aggregation', () => {
    expect(ds._compute_label('$metric/$aggregation', null, 'cpu', 'mean')).toBe('cpu/mean');
  });

  test('interpolates ${metric} and ${aggregation}', () => {
    expect(ds._compute_label('${metric}/${aggregation}', null, 'load', 'max')).toBe('load/max');
  });

  test('interpolates resource attributes', () => {
    const resource = { id: 'r1', host: 'web01' };
    expect(ds._compute_label('$host/$metric', resource, 'cpu', 'mean')).toBe('web01/cpu');
  });
});

// ---------------------------------------------------------------------------
// isJsonQuery
// ---------------------------------------------------------------------------

describe('isJsonQuery', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('returns true for JSON objects', () => {
    expect(ds.isJsonQuery('{"type": "=", "ref": "generic"}')).toBe(true);
    expect(ds.isJsonQuery('  { } ')).toBe(true);
  });

  test('returns false for non-JSON (simple filter strings)', () => {
    expect(ds.isJsonQuery('host=web01')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// formatQueryTemplate
// ---------------------------------------------------------------------------

describe('formatQueryTemplate', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('returns string unchanged', () => {
    expect(ds.formatQueryTemplate('hello')).toBe('hello');
  });

  test('wraps array values in a JSON array', () => {
    expect(ds.formatQueryTemplate(['a', 'b'])).toBe('["a", "b"]');
  });
});

// ---------------------------------------------------------------------------
// buildAttributeParam
// ---------------------------------------------------------------------------

describe('buildAttributeParam', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('extracts $var and ${var} from display_attribute', () => {
    const result = ds.buildAttributeParam('id', '${host} ${name}');
    expect(result).toContain('id');
    expect(result).toContain('host');
    expect(result).toContain('name');
  });

  test('deduplicates entries', () => {
    const result = ds.buildAttributeParam('host', '$host');
    expect(result.filter(v => v === 'host').length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// _parse_measures
// ---------------------------------------------------------------------------

describe('_parse_measures', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('returns an empty datapoints array for empty input', () => {
    const result = ds._parse_measures('cpu', [], false);
    expect(result.target).toBe('cpu');
    expect(result.datapoints).toEqual([]);
  });

  test('converts Gnocchi [timestamp, granularity, value] tuples to [value, ms]', () => {
    const measures = [
      ['2024-01-01T00:00:00+00:00', 300, 42.5],
      ['2024-01-01T00:05:00+00:00', 300, 50.0],
    ];
    const result = ds._parse_measures('cpu', measures, false);
    expect(result.target).toBe('cpu');
    expect(result.datapoints.length).toBe(2);
    // Each datapoint is [value, timestamp_ms]
    expect(result.datapoints[0][0]).toBe(42.5);
    expect(result.datapoints[1][0]).toBe(50.0);
    // Timestamps should be in ascending order
    expect(result.datapoints[0][1]).toBeLessThan(result.datapoints[1][1]);
  });

  test('fills gaps with zeros when draw_missing_datapoint_as_zero is true', () => {
    // Two measures 10 minutes apart with granularity of 300s — a gap of 1 period in between
    const measures = [
      ['2024-01-01T00:00:00+00:00', 300, 1],
      ['2024-01-01T00:10:00+00:00', 300, 2],
    ];
    const result = ds._parse_measures('cpu', measures, true);
    // Original 2 points + 1 zero fill = 3 points
    expect(result.datapoints.length).toBe(3);
    const values = result.datapoints.map(d => d[0]);
    expect(values).toContain(0);
  });
});

// ---------------------------------------------------------------------------
// checkMandatoryFields
// ---------------------------------------------------------------------------

describe('checkMandatoryFields', () => {
  let ds: GnocchiDatasource;
  beforeEach(() => { ds = new GnocchiDatasource(makeSettings()); });

  test('metric mode requires metric_id', () => {
    expect(ds.checkMandatoryFields({ queryMode: 'metric', metric_id: '' })).toBe(false);
    expect(ds.checkMandatoryFields({ queryMode: 'metric', metric_id: 'abc' })).toBe(true);
  });

  test('resource mode requires resource_id, metric_name, and aggregator', () => {
    expect(ds.checkMandatoryFields({
      queryMode: 'resource', resource_id: 'r1', metric_name: 'cpu', aggregator: 'mean',
    })).toBe(true);
    expect(ds.checkMandatoryFields({
      queryMode: 'resource', resource_id: '', metric_name: 'cpu', aggregator: 'mean',
    })).toBe(false);
  });

  test('dynamic_aggregates mode requires operations', () => {
    expect(ds.checkMandatoryFields({ queryMode: 'dynamic_aggregates', operations: '' })).toBe(false);
    expect(ds.checkMandatoryFields({ queryMode: 'dynamic_aggregates', operations: '(+metric1 metric2)' })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Constructor — auth mode wiring
// ---------------------------------------------------------------------------

describe('constructor auth modes', () => {
  test('noauth sets X-Project-Id and X-User-Id headers', () => {
    const ds = new GnocchiDatasource(makeSettings({
      jsonData: { mode: 'noauth', project: 'myproj', username: 'alice', roles: 'member', domain: 'default' },
    }));
    expect(ds.default_headers['X-Project-Id']).toBe('myproj');
    expect(ds.default_headers['X-User-Id']).toBe('alice');
  });

  test('token mode sets X-Auth-Token header', () => {
    const ds = new GnocchiDatasource(makeSettings({
      jsonData: { mode: 'token', token: 'my-token', domain: 'default' },
    }));
    expect(ds.default_headers['X-Auth-Token']).toBe('my-token');
  });

  test('keystone mode sets url=null and keystone_endpoint', () => {
    const ds = new GnocchiDatasource(makeSettings({
      url: 'http://keystone.local/',
      jsonData: { mode: 'keystone', domain: 'default' },
    }));
    expect(ds.url).toBeNull();
    expect(ds.keystone_endpoint).toBe('http://keystone.local/');
  });

  test('basic auth sets Authorization header', () => {
    const ds = new GnocchiDatasource(makeSettings({
      basicAuth: 'Basic dXNlcjpwYXNz',
      jsonData: { mode: 'noauth', domain: 'default' },
    }));
    expect(ds.default_headers['Authorization']).toBe('Basic dXNlcjpwYXNz');
  });

  test('url is sanitized to always end with /', () => {
    const ds = new GnocchiDatasource(makeSettings({ url: 'http://gnocchi.local' }));
    expect(ds.url).toBe('http://gnocchi.local/');
  });
});

// ---------------------------------------------------------------------------
// HTTP layer — _do_fetch via getBackendSrv().fetch mock
// ---------------------------------------------------------------------------

describe('HTTP layer', () => {
  let ds: GnocchiDatasource;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    ds = new GnocchiDatasource(makeSettings({ url: 'http://gnocchi.local/' }));
    fetchMock = getBackendSrv().fetch as jest.Mock;
    fetchMock.mockReset();
  });

  afterEach(() => { jest.restoreAllMocks(); });

  function mockFetch(status: number, body: any, headers: Record<string, string> = {}) {
    if (status >= 200 && status < 300) {
      fetchMock.mockReturnValue(of({ data: body, status, ok: true, headers, statusText: 'OK' }));
    } else {
      fetchMock.mockReturnValue(throwError(() => ({ status, statusText: 'Error', data: body })));
    }
  }

  test('makes a GET request to the correct URL', async () => {
    mockFetch(200, []);
    await (ds as any)._gnocchi_request({ url: 'v1/resource' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'http://gnocchi.local/v1/resource', method: 'GET' }),
    );
  });

  test('serialises query params into the URL', async () => {
    mockFetch(200, []);
    await (ds as any)._gnocchi_request({ url: 'v1/metric', params: { aggregation: 'mean', granularity: 300 } });
    const calledUrl: string = fetchMock.mock.calls[0][0].url;
    expect(calledUrl).toContain('aggregation=mean');
    expect(calledUrl).toContain('granularity=300');
  });

  test('repeats array params (groupby=a&groupby=b)', async () => {
    mockFetch(200, []);
    await (ds as any)._gnocchi_request({ url: 'v1/aggregates', params: { groupby: ['host', 'region'] } });
    const calledUrl: string = fetchMock.mock.calls[0][0].url;
    expect(calledUrl).toContain('groupby=host');
    expect(calledUrl).toContain('groupby=region');
  });

  test('throws a normalised error on non-2xx response', async () => {
    mockFetch(404, { message: 'Not found' });
    await expect((ds as any)._gnocchi_request({ url: 'v1/metric/bad-id' })).rejects.toMatchObject({ status: 404 });
  });

  test('throws a connection error when fetch itself throws', async () => {
    fetchMock.mockReturnValue(throwError(() => new Error('Network error')));
    await expect((ds as any)._gnocchi_request({ url: 'v1/resource' })).rejects.toMatchObject({
      message: expect.stringContaining('unreachable'),
    });
  });

  test('retries once on 401 when keystone is configured', async () => {
    ds.keystone_endpoint = 'http://keystone.local/';
    ds.url = 'http://gnocchi.local/';

    const keystoneBody = {
      token: { catalog: [{ type: 'metric', endpoints: [{ interface: 'public', url: 'http://gnocchi.local/' }] }] },
    };
    fetchMock
      .mockReturnValueOnce(throwError(() => ({ status: 401, statusText: 'Unauthorized', data: null })))
      .mockReturnValueOnce(of({ data: keystoneBody, status: 200, ok: true, headers: { 'x-subject-token': 'new-token' }, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: [], status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const result = await (ds as any)._gnocchi_request({ url: 'v1/resource' });
    expect(result).toEqual([]);
    expect(fetchMock.mock.calls.length).toBe(3);
    expect(ds.default_headers['X-Auth-Token']).toBe('new-token');
  });

  test('testDatasource returns success on 200', async () => {
    mockFetch(200, {});
    const result = await ds.testDatasource();
    expect(result.status).toBe('success');
  });

  test('testDatasource returns error on 401', async () => {
    mockFetch(401, {});
    const result = await ds.testDatasource();
    expect(result.status).toBe('error');
    expect(result.message).toMatch(/auth/i);
  });
});

// ---------------------------------------------------------------------------
// query() — per-mode HTTP dispatch
// ---------------------------------------------------------------------------

describe('query()', () => {
  let ds: GnocchiDatasource;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    ds = new GnocchiDatasource(makeSettings({ url: 'http://gnocchi.local/' }));
    fetchMock = getBackendSrv().fetch as jest.Mock;
    fetchMock.mockReset();
  });
  afterEach(() => { jest.restoreAllMocks(); });

  function mockFetch(status: number, body: any) {
    if (status >= 200 && status < 300) {
      fetchMock.mockReturnValue(of({ data: body, status, ok: true, headers: {}, statusText: 'OK' }));
    } else {
      fetchMock.mockReturnValue(throwError(() => ({ status, statusText: 'Error', data: body })));
    }
  }

  function makeQueryOptions(targets: any[]) {
    return {
      range: {
        from: { toISOString: () => '2024-01-01T00:00:00.000Z' },
        to: { toISOString: () => '2024-01-02T00:00:00.000Z' },
      },
      targets,
      scopedVars: {},
      interval: '60',
      timezone: 'UTC',
      app: 'dashboard',
      requestId: 'test',
      startTime: 0,
    } as any;
  }

  const measures = [
    ['2024-01-01T00:00:00+00:00', 300, 42.5],
    ['2024-01-01T00:05:00+00:00', 300, 50.0],
  ];

  test('skips hidden targets', async () => {
    mockFetch(200, []);
    const target = { refId: 'A', hide: true, queryMode: 'metric', metric_id: 'abc' };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('skips targets with missing mandatory fields', async () => {
    mockFetch(200, []);
    const target = { refId: 'A', queryMode: 'metric', metric_id: '' };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('metric mode — fetches metric info then measures', async () => {
    const mockMetric = { id: 'metric-id-1', name: 'cpu', resource: { id: 'r1' } };
    fetchMock
      .mockReturnValueOnce(of({ data: mockMetric, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: measures, status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const target = { refId: 'A', queryMode: 'metric', metric_id: 'metric-id-1', aggregator: 'mean', granularity: '', label: '' };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data.length).toBe(1);
    expect(result.data[0].target).toBe('metric-id-1');
    expect(result.data[0].datapoints.length).toBe(2);

    expect(fetchMock.mock.calls[0][0].url).toContain('v1/metric/metric-id-1');
    expect(fetchMock.mock.calls[1][0].url).toContain('v1/metric/metric-id-1/measures');
    expect(fetchMock.mock.calls[1][0].url).toContain('aggregation=mean');
  });

  test('resource mode — fetches resource then measures', async () => {
    const mockResource = { id: 'res-1', host: 'web01' };
    fetchMock
      .mockReturnValueOnce(of({ data: mockResource, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: measures, status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const target = {
      refId: 'A', queryMode: 'resource', resource_type: 'generic',
      resource_id: 'res-1', metric_name: 'cpu', aggregator: 'mean', granularity: '', label: '',
    };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data.length).toBe(1);
    expect(result.data[0].datapoints.length).toBe(2);

    expect(fetchMock.mock.calls[0][0].url).toContain('v1/resource/generic/res-1');
    expect(fetchMock.mock.calls[1][0].url).toContain('v1/resource/generic/res-1/metric/cpu/measures');
  });

  test('resource_search mode — searches resources then fetches per-metric measures', async () => {
    const mockResources = [{ id: 'r1', metrics: { cpu: 'metric-aaa' } }];
    fetchMock
      .mockReturnValueOnce(of({ data: mockResources, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: measures, status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const target = {
      refId: 'A', queryMode: 'resource_search', resource_type: 'generic',
      resource_search: '{"=": {"type": "generic"}}', metric_name: 'cpu',
      aggregator: 'mean', granularity: '', label: '',
    };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data.length).toBe(1);
    expect(result.data[0].datapoints.length).toBe(2);

    expect(fetchMock.mock.calls[0][0].url).toContain('v1/search/resource/generic');
    expect(fetchMock.mock.calls[1][0].url).toContain('v1/metric/metric-aaa/measures');
  });

  test('dynamic_aggregates mode — POSTs to v1/aggregates', async () => {
    const aggregatesResult = {
      references: [],
      measures: { aggregated: measures },
    };
    mockFetch(200, aggregatesResult);

    const target = {
      refId: 'A', queryMode: 'dynamic_aggregates',
      resource_type: 'generic', resource_search: '',
      operations: '(metric metric-id-1 mean)', fill: 0, needed_overlap: 0,
      groupby: '', label: 'my-agg',
    };
    const result = await ds.query(makeQueryOptions([target]));
    expect(result.data.length).toBeGreaterThan(0);

    const req = fetchMock.mock.calls[0][0];
    expect(req.url).toContain('v1/aggregates');
    expect(req.method).toBe('POST');
    expect(req.data.operations).toBe('(metric metric-id-1 mean)');
  });

  test('multiple targets run concurrently and are merged', async () => {
    fetchMock
      .mockReturnValueOnce(of({ data: { id: 'm1', name: 'cpu', resource: null }, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: { id: 'm2', name: 'disk', resource: null }, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: measures, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: measures, status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const targets = [
      { refId: 'A', queryMode: 'metric', metric_id: 'm1', aggregator: 'mean', granularity: '', label: '' },
      { refId: 'B', queryMode: 'metric', metric_id: 'm2', aggregator: 'mean', granularity: '', label: '' },
    ];
    const result = await ds.query(makeQueryOptions(targets));
    expect(result.data.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// metricFindQuery()
// ---------------------------------------------------------------------------

describe('metricFindQuery()', () => {
  let ds: GnocchiDatasource;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    ds = new GnocchiDatasource(makeSettings({ url: 'http://gnocchi.local/' }));
    fetchMock = getBackendSrv().fetch as jest.Mock;
    fetchMock.mockReset();
  });
  afterEach(() => { jest.restoreAllMocks(); });

  function mockFetch(status: number, body: any) {
    if (status >= 200 && status < 300) {
      fetchMock.mockReturnValue(of({ data: body, status, ok: true, headers: {}, statusText: 'OK' }));
    } else {
      fetchMock.mockReturnValue(throwError(() => ({ status, statusText: 'Error', data: body })));
    }
  }

  test('resources() format — POSTs search, returns text/value pairs', async () => {
    const resources = [
      { id: 'r1', host: 'web01', metrics: {} },
      { id: 'r2', host: 'web02', metrics: {} },
    ];
    fetchMock
      .mockReturnValueOnce(of({ data: { build: '4.3.0' }, status: 200, ok: true, headers: {}, statusText: 'OK' }))
      .mockReturnValueOnce(of({ data: resources, status: 200, ok: true, headers: {}, statusText: 'OK' }));

    const result = await ds.metricFindQuery('resources(generic, $host, id, {})');
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(2);
    expect(result[0]).toMatchObject({ text: 'web01', value: 'r1' });
    expect(result[1]).toMatchObject({ text: 'web02', value: 'r2' });
  });

  test('metrics() format — GETs resource, returns metric name list', async () => {
    const resource = { id: 'r1', metrics: { cpu: 'abc', disk: 'def' } };
    mockFetch(200, resource);

    const result = await ds.metricFindQuery('metrics(r1)');
    expect(result.length).toBe(2);
    const texts = result.map(r => r.text).sort();
    expect(texts).toEqual(['cpu', 'disk']);

    expect(fetchMock.mock.calls[0][0].url).toContain('v1/resource/generic/r1');
  });

  test('unknown query format returns empty array', async () => {
    const result = await ds.metricFindQuery('not_a_known_format(...)');
    expect(result).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
