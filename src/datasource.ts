import * as _ from "lodash";
import moment from "moment";
import {
  DataSourceApi,
  DataSourceInstanceSettings,
  DataQueryRequest,
  DataQueryResponse,
  MetricFindValue,
} from '@grafana/data';
import { getBackendSrv, getTemplateSrv } from '@grafana/runtime';
import { lastValueFrom } from 'rxjs';
import { GnocchiQuery, GnocchiDataSourceOptions } from './types';

interface GnocchiRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  params?: Record<string, any>;
  data?: any;
}

interface GnocchiError {
  status?: number;
  statusText?: string;
  message?: string;
  data?: { message?: string; error?: { message?: string } };
}

export class GnocchiDatasource extends DataSourceApi<GnocchiQuery, GnocchiDataSourceOptions> {
  version: number | null;
  supportMetrics: boolean;
  default_headers: Record<string, string>;
  withCredentials: boolean;
  domain: string;
  project: string;
  username: string;
  password: string;
  auth_mode: string;
  roles: string;
  url: string | null;
  keystone_endpoint: string | null;
  resource_types: any;

  private readonly templateSrv = getTemplateSrv();

  readonly NOT_FOUND = "none found";
  readonly INVALID_QUERY = "-- invalid query --";
  readonly GENERIC_ATTRIBUTES = [
    "created_by_project_id", "created_by_user_id", "creator",
    "ended_at", "id", "original_resource_id", "project_id",
    "revision_end", "revision_start", "started_at", "type", "user_id",
  ];

  constructor(instanceSettings: DataSourceInstanceSettings<GnocchiDataSourceOptions>) {
    super(instanceSettings);
    this.supportMetrics = true;
    this.version = null;
    this.withCredentials = false;
    this.resource_types = [];

    this.default_headers = { 'Content-Type': 'application/json' };

    this.keystone_endpoint = null;
    this.url = this.sanitize_url(instanceSettings.url);

    const jsonData = instanceSettings.jsonData ?? ({} as GnocchiDataSourceOptions);
    this.auth_mode = jsonData.mode;
    this.project = jsonData.project;
    this.username = jsonData.username;
    this.password = jsonData.password;
    this.roles = jsonData.roles;
    this.domain = jsonData.domain || 'default';

    if (!this.roles) {
      this.roles = 'admin';
    }

    if (instanceSettings.basicAuth || instanceSettings.withCredentials) {
      this.withCredentials = true;
    }

    if (instanceSettings.basicAuth) {
      this.default_headers['Authorization'] = instanceSettings.basicAuth;
    } else if (this.auth_mode === 'token') {
      this.default_headers['X-Auth-Token'] = jsonData.token;
    } else if (this.auth_mode === 'noauth') {
      this.default_headers['X-Project-Id'] = this.project;
      this.default_headers['X-User-Id'] = this.username;
      this.default_headers['X-Domain-Id'] = this.domain;
      this.default_headers['X-Roles'] = this.roles;
    } else if (this.auth_mode === 'keystone') {
      this.url = null;
      this.keystone_endpoint = this.sanitize_url(instanceSettings.url);
    }
  }

  ////////////////
  // Plugins API
  ////////////////

  async query(options: DataQueryRequest<GnocchiQuery>): Promise<DataQueryResponse> {
    const targets = _.filter(options.targets, (target: any) => !target.hide);

    const promises = _.map(targets, (target: any) => {
      const default_measures_req: any = {
        url: null,
        data: null,
        method: null,
        params: {
          aggregation: null,
          reaggregation: null,
          start: options.range.from.toISOString(),
          end: null,
          stop: null,
          granularity: null,
          filter: null,
          needed_overlap: null,
          fill: null,
          details: null,
          groupby: null,
          metric: null,
        },
      };

      if (options.range.to) {
        // NOTE(sileht): Gnocchi API looks inconsistent
        default_measures_req.params.end = options.range.to.toISOString();
        default_measures_req.params.stop = options.range.to.toISOString();
      }

      let resource_type: string;
      let metric_regex: string;
      let resource_search: string;
      let resource_id: string;
      let metric_id: string;
      let user_label: string;
      let granularity: string;
      let operations: string;
      let groupby: string;

      try {
        if (!this.checkMandatoryFields(target)) {
          return Promise.resolve([]);
        }

        metric_regex  = this.templateSrv.replace(target.metric_name,    options.scopedVars, 'regex');
        resource_search = this.templateSrv.replace(target.resource_search, options.scopedVars, this.formatQueryTemplate);
        operations    = this.templateSrv.replace(target.operations,     options.scopedVars, this.formatUnsupportedMultiValue('Operations'));
        resource_id   = this.templateSrv.replace(target.resource_id,    options.scopedVars, this.formatUnsupportedMultiValue('Resource ID'));
        metric_id     = this.templateSrv.replace(target.metric_id,      options.scopedVars, this.formatUnsupportedMultiValue('Metric ID'));
        user_label    = this.templateSrv.replace(target.label,          options.scopedVars, this.formatLabelTemplate);
        granularity   = this.templateSrv.replace(target.granularity,    options.scopedVars, this.formatUnsupportedMultiValue('Granularity'));
        groupby       = this.templateSrv.replace(target.groupby,        options.scopedVars, this.formatGroupBy);

        if ((target.queryMode === 'resource_search' || target.queryMode === 'resource_aggregation')
            && this.isJsonQuery(resource_search)) {
          try {
            JSON.stringify(JSON.parse(resource_search));
          } catch (err) {
            throw { message: 'Query JSON is malformed: ' + err };
          }
        }
      } catch (err) {
        return Promise.reject(err);
      }

      resource_type = target.resource_type;

      if (granularity) {
        default_measures_req.params.granularity = granularity;
      }
      if (target.queryMode !== 'dynamic_aggregates') {
        default_measures_req.params.aggregation = target.aggregator;
      }

      /* DYNAMIC AGGREGATES */
      if (target.queryMode === 'dynamic_aggregates') {
        default_measures_req.url = 'v1/aggregates';
        default_measures_req.method = 'POST';
        default_measures_req.params.fill = target.fill;
        default_measures_req.params.needed_overlap = target.needed_overlap;
        default_measures_req.params.details = 'true';
        if (groupby) {
          default_measures_req.params.groupby = _.split(groupby, ',');
        }
        default_measures_req.data = { operations };
        if (resource_search && resource_search.trim() !== '') {
          default_measures_req.data.search = resource_search;
          default_measures_req.data.resource_type = resource_type;
        }
        if (groupby) {
          return this._retrieve_aggregates_groupby(user_label || 'unlabeled', default_measures_req);
        }
        return this._retrieve_aggregates(user_label || 'unlabeled', default_measures_req);

      /* RESOURCE GROUPBY */
      } else if (target.queryMode === 'resource_aggregation' && target.groupby) {
        this.ReqAddResourceQueryAttributes(default_measures_req, resource_type, resource_search);
        default_measures_req.url = 'v1/aggregation/resource/' + resource_type + '/metric/' + target.metric_name;
        default_measures_req.params.groupby = _.split(groupby, ',');
        this.ReqAddAggregationOptions(default_measures_req, target);
        return this._retrieve_legacy_aggregation_groupby(user_label || 'unlabeled', default_measures_req);

      /* RESOURCE SEARCH AND AGGREGATION */
      } else if (target.queryMode === 'resource_search' || target.queryMode === 'resource_aggregation') {
        const resource_search_req: any = { url: null, method: null, data: null, params: { filter: null } };
        this.ReqAddResourceQueryAttributes(resource_search_req, resource_type, resource_search);
        return this._gnocchi_request<any[]>(resource_search_req).then((result) => {
          const re = new RegExp(metric_regex);
          const metrics: Record<string, string> = {};

          _.forEach(result, (resource) => {
            _.forOwn(resource.metrics, (id: string, name: string) => {
              if (re.test(name)) {
                metrics[id] = this._compute_label(user_label, resource, name, target.aggregator);
              }
            });
          });

          if (target.queryMode === 'resource_search') {
            /* RESOURCE SEARCH */
            return Promise.all(_.map(metrics, (label, id) => {
              const measures_req = _.merge({}, default_measures_req);
              measures_req.url = 'v1/metric/' + id + '/measures';
              return this._retrieve_measures(label, measures_req, target.draw_missing_datapoint_as_zero);
            }));
          }

          /* RESOURCE AGGREGATION */
          const measures_req = _.merge({}, default_measures_req);
          measures_req.url = 'v1/aggregation/metric';
          measures_req.params.metric = _.keysIn(metrics);
          this.ReqAddAggregationOptions(measures_req, target);
          // draw_missing_datapoint_as_zero is handled by fill for aggregations
          return this._retrieve_measures(user_label || 'unlabeled', measures_req, false);
        });

      /* RESOURCE */
      } else if (target.queryMode === 'resource') {
        const resource_req = { url: 'v1/resource/' + resource_type + '/' + resource_id };
        return this._gnocchi_request<any>(resource_req).then((resource) => {
          const label = this._compute_label(user_label, resource, metric_regex, target.aggregator);
          default_measures_req.url = ('v1/resource/' + resource_type + '/' +
                                      resource_id + '/metric/' + metric_regex + '/measures');
          return this._retrieve_measures(label, default_measures_req, target.draw_missing_datapoint_as_zero);
        });

      /* METRIC */
      } else if (target.queryMode === 'metric') {
        const metric_req = { url: 'v1/metric/' + metric_id };
        return this._gnocchi_request<any>(metric_req).then((metric) => {
          // NOTE(sileht): The resource returned is currently incomplete
          // https://github.com/gnocchixyz/gnocchi/issues/310
          const label = user_label
            ? this._compute_label(user_label, metric.resource, metric.name, target.aggregator)
            : metric_id;
          default_measures_req.url = 'v1/metric/' + metric_id + '/measures';
          return this._retrieve_measures(label, default_measures_req, target.draw_missing_datapoint_as_zero);
        });
      }

      return Promise.resolve([]);
    });

    const results = await Promise.all(promises);
    // TODO Stage 4: convert legacy {target,datapoints} format to proper DataFrame
    return { data: _.flattenDeep(results) as any[] };
  }

  //////////////////////
  /// Measures helpers
  //////////////////////

  _strip_nulls_from_req(reqs: any): any {
    for (const param in reqs.params) {
      if (reqs.params[param] === null) {
        delete reqs.params[param];
      }
    }
    return reqs;
  }

  _retrieve_measures(label: string, reqs: any, draw_missing_datapoint_as_zero: boolean): Promise<any> {
    reqs = this._strip_nulls_from_req(reqs);
    return this._gnocchi_request<any[]>(reqs).then((result) => {
      return this._parse_measures(label, result, draw_missing_datapoint_as_zero);
    });
  }

  _retrieve_aggregates(user_label: string, reqs: any): Promise<any> {
    reqs = this._strip_nulls_from_req(reqs);
    return this._gnocchi_request<any>(reqs).then((result) => {
      if (result.search === undefined) {
        const metrics: Record<string, any> = {};
        _.forEach(result.references, (metric: any) => {
          metrics[metric.id] = metric;
        });
        return _.map(Object.keys(result.measures), (mid) => {
          if (mid === 'aggregated') {
            const label = this._compute_label(user_label, null, 'aggregated', '');
            return this._parse_measures(label, result.measures.aggregated, false);
          }
          return _.map(Object.keys(result.measures[mid]), (agg) => {
            const label = this._compute_label(user_label, null, mid, agg);
            return this._parse_measures(label, result.measures[mid][agg], false);
          });
        });
      }

      const resources: Record<string, any> = {};
      _.forEach(result.references, (resource: any) => {
        resources[resource.id] = resource;
      });
      return _.map(Object.keys(result.measures), (rid) => {
        if (rid === 'aggregated') {
          const label = this._compute_label(user_label, null, 'aggregated', '');
          return this._parse_measures(label, result.measures.aggregated, false);
        }
        return _.map(Object.keys(result.measures[rid]), (metric_name) => {
          return _.map(Object.keys(result.measures[rid][metric_name]), (agg) => {
            const label = this._compute_label(user_label, resources[rid], metric_name, agg);
            return this._parse_measures(label, result.measures[rid][metric_name][agg], false);
          });
        });
      });
    });
  }

  _retrieve_legacy_aggregation_groupby(user_label: string, reqs: any): Promise<any> {
    reqs = this._strip_nulls_from_req(reqs);
    return this._gnocchi_request<any[]>(reqs).then((result) => {
      return _.map(result, (group) => {
        const label = this._compute_label(user_label, group.group, 'aggregated', '');
        return this._parse_measures(label, group.measures, false);
      });
    });
  }

  _retrieve_aggregates_groupby(user_label: string, reqs: any): Promise<any> {
    reqs = this._strip_nulls_from_req(reqs);
    return this._gnocchi_request<any[]>(reqs).then((result) => {
      return _.map(result, (group) => {
        const measures = group.measures.measures;
        const resources: Record<string, any> = {};
        _.forEach(group.measures.references, (resource: any) => {
          resources[resource.id] = resource;
        });
        return _.map(Object.keys(measures), (rid) => {
          if (rid === 'aggregated') {
            const label = this._compute_label(user_label, group.group, 'aggregated', '');
            return this._parse_measures(label, measures.aggregated, false);
          }
          return _.map(Object.keys(measures[rid]), (metric_name) => {
            return _.map(Object.keys(measures[rid][metric_name]), (agg) => {
              const label = this._compute_label(user_label, resources[rid], metric_name, agg);
              return this._parse_measures(label, measures[rid][metric_name][agg], false);
            });
          });
        });
      });
    });
  }

  _parse_measures(name: string, measures: any[], draw_missing_datapoint_as_zero: boolean) {
    const dps: [number, number][] = [];
    let last_granularity: number;
    let last_timestamp: moment.Moment;
    let last_value: number;

    // NOTE(sileht): samples are ordered by granularity, then timestamp.
    _.each(_.toArray(measures).reverse(), (metricData) => {
      const granularity = metricData[1];
      const timestamp = moment(metricData[0], moment.ISO_8601);
      const value = metricData[2];

      if (last_timestamp !== undefined) {
        // We have a more precise granularity
        if (timestamp.valueOf() >= last_timestamp.valueOf()) {
          return;
        }
        if (draw_missing_datapoint_as_zero) {
          const c_timestamp = last_timestamp.clone();
          c_timestamp.subtract(last_granularity, 'seconds');
          while (timestamp.valueOf() < c_timestamp.valueOf()) {
            dps.push([0, c_timestamp.valueOf()]);
            c_timestamp.subtract(last_granularity, 'seconds');
          }
        }
      }
      last_timestamp = timestamp;
      last_granularity = granularity;
      last_value = value;
      dps.push([last_value, last_timestamp.valueOf()]);
    });
    return { target: name, datapoints: _.toArray(dps).reverse() };
  }

  _compute_label(label: string, resource: any, metric: string, aggregation: string): string {
    if (label) {
      let res = label;
      if (resource) {
        _.forOwn(resource, (value: any, key: string) => {
          res = res.replace('${' + key + '}', value);
          res = res.replace('$' + key, value);
        });
      }
      res = res.replace('$metric', metric);
      res = res.replace('${metric}', metric);
      res = res.replace('$aggregation', aggregation);
      res = res.replace('${aggregation}', aggregation);
      res = res.replace('$aggregator', aggregation);
      res = res.replace('${aggregator}', aggregation);
      return res;
    }
    return resource ? resource.id : 'no label';
  }

  /////////////////////////
  /// Completion queries
  /////////////////////////

  getCompletionsCacheForResourceAttributeValue(resource_type: string, attr: string): Promise<string[]> {
    const req: any = { url: null, method: null, data: null, params: { filter: null, attrs: attr } };
    this.ReqAddResourceQueryAttributes(req, resource_type, '{}');
    return this._gnocchi_request<any[]>(req).then((resources) => {
      return _.map(resources, (r) => r[attr]);
    });
  }

  getCompletionsCacheForResource(resources: any[], metric_regex: string): Promise<any> {
    const re = new RegExp(metric_regex);
    const all_metrics: string[] = [];
    const match_metrics: string[] = [];

    _.forEach(resources, (resource) => {
      _.forOwn(resource.metrics, (id: string, name: string) => {
        all_metrics.push(name);
        if (re.test(name)) {
          match_metrics.push(id);
        }
      });
    });
    all_metrics.sort();

    if (!metric_regex) {
      return Promise.resolve({
        resources,
        metrics: _.sortedUniq(all_metrics),
        aggregators: [this.NOT_FOUND],
      });
    }

    return Promise.all(_.map(_.sortedUniq(match_metrics), (metric) => {
      return this._gnocchi_request<any>({ url: 'v1/metric/' + metric });
    })).then((metric_objs) => {
      let aggregators: string[] = _.flattenDeep(_.map(metric_objs, (metric) => {
        return metric.archive_policy.aggregation_methods;
      }));
      aggregators.sort();

      if (aggregators.length === 0) {
        aggregators.push(this.NOT_FOUND);
      }
      if (all_metrics.length === 0) {
        all_metrics.push(this.NOT_FOUND);
      }
      return {
        resources,
        metrics: _.sortedUniq(all_metrics),
        aggregators: _.sortedUniq(aggregators),
      };
    });
  }

  getCompletionsCache(target: any, cached_resources: any[] | null): Promise<any> {
    /* METRIC */
    if (target.queryMode === 'metric' && target.metric_id) {
      const fake_resource = { metrics: { fake: target.metric_id } };
      return this.getCompletionsCacheForResource([fake_resource], 'fake');

    /* RESOURCE */
    } else if (target.queryMode === 'resource' && target.resource_id) {
      if (cached_resources) {
        return this.getCompletionsCacheForResource(cached_resources, '^' + target.metric_name + '$');
      }
      return this._gnocchi_request<any>({ url: 'v1/resource/generic/' + target.resource_id }).then(
        (result) => this.getCompletionsCacheForResource([result], '^' + target.metric_name + '$'),
        ()       => this.getCompletionsCacheForResource([],       '^' + target.metric_name + '$'),
      );

    /* AGGREGATION */
    } else if (target.resource_search) {
      let metric_regex = this.templateSrv.replace(target.metric_name, {}, 'regex');
      if (target.queryMode === 'dynamic_aggregates') {
        metric_regex = null;
      }
      if (cached_resources) {
        return this.getCompletionsCacheForResource(cached_resources, metric_regex);
      }
      const req: any = { url: null, method: null, data: null, params: { filter: null } };
      const resource_search = this.templateSrv.replace(target.resource_search, {}, this.formatQueryTemplate);
      this.ReqAddResourceQueryAttributes(req, target.resource_type, resource_search);
      return this._gnocchi_request<any[]>(req).then(
        (result) => this.getCompletionsCacheForResource(result, metric_regex),
        ()       => this.getCompletionsCacheForResource([],     metric_regex),
      );

    } else {
      return Promise.resolve({
        resources: [],
        metrics: [this.NOT_FOUND],
        aggregators: [this.NOT_FOUND],
      });
    }
  }

  metricFindQuery(query: string): Promise<MetricFindValue[]> {
    const req: any = { method: 'POST', url: null, data: null, params: { filter: null, attrs: null } };
    let resource_type: string;
    let display_attribute: string;
    let value_attribute: string;
    let resource_search: string;

    let resourceQuery = query.match(/^resources\(([^,]*),\s?([^,]*),\s?([^,]+?),\s?([^\)]+?)\)/);
    if (resourceQuery) {
      resource_type      = resourceQuery[1];
      display_attribute  = resourceQuery[2];
      value_attribute    = resourceQuery[3];
      resource_search    = resourceQuery[4];
    } else {
      // NOTE(sileht): try legacy format
      resourceQuery = query.match(/^resources\(([^,]*),\s?([^,]*),\s?([^\)]+?)\)/);
      if (resourceQuery) {
        resource_type     = resourceQuery[1];
        display_attribute = '$' + resourceQuery[2];
        value_attribute   = resourceQuery[2];
        resource_search   = resourceQuery[3];
      }
    }

    if (resourceQuery) {
      if (value_attribute.charAt(0) === '$') {
        value_attribute = value_attribute.slice(1);
      }
      try {
        req.url = this.templateSrv.replace('v1/search/resource/' + resource_type);
        resource_search = this.templateSrv.replace(resource_search, {}, this.formatQueryTemplate);
        if (this.isJsonQuery(resource_search)) {
          JSON.stringify(JSON.parse(resource_search));
        }
      } catch (err) {
        return Promise.reject(err);
      }

      if (this.isJsonQuery(resource_search)) {
        req.data = resource_search;
      } else {
        req.params.filter = resource_search;
      }

      const parseResponse = (result: any[]) => {
        if (value_attribute === 'metrics') {
          return _.flatten(_.map(result, () => {
            return this._gnocchi_request<any[]>(req).then((res) => {
              return _.flatten(_.map(res, (resource) => _.keys(resource.metrics)));
            });
          }));
        }
        return _.map(result, (resource) => {
          const display = this._compute_label(display_attribute, resource, 'unknown', 'none');
          return { text: display, value: resource[value_attribute] };
        });
      };

      return this.requireVersion('4.2.0').then(() => {
        req.params.attrs = this.buildAttributeParam(value_attribute, display_attribute);
        return this._gnocchi_request<any[]>(req).then(parseResponse) as Promise<MetricFindValue[]>;
      }).catch(() => {
        return this._gnocchi_request<any[]>(req).then(parseResponse) as Promise<MetricFindValue[]>;
      });
    }

    const metricsQuery = query.match(/^metrics\(([^\)]+?)\)/);
    if (metricsQuery) {
      try {
        req.method = 'GET';
        req.url = 'v1/resource/generic/' + this.templateSrv.replace(metricsQuery[1]);
      } catch (err) {
        return Promise.reject(err);
      }
      return this._gnocchi_request<any>(req).then((resource) => {
        return _.map(Object.keys(resource.metrics), (m): MetricFindValue => ({ text: m, value: m }));
      });
    }

    return Promise.resolve([]);
  }

  ////////////////////////////
  /// Datasource validation
  ////////////////////////////

  testDatasource(): Promise<{ status: string; message: string; title: string }> {
    return this._gnocchi_request({ url: 'v1/resource' }).then(
      () => ({ status: 'success', message: 'Data source is working', title: 'Success' }),
      (reason: GnocchiError) => {
        if (reason.status === 401) {
          return { status: 'error', message: 'Data source authentification fail', title: 'Authentification error' };
        } else if (reason.message) {
          return { status: 'error', message: reason.message, title: 'Error' };
        }
        return { status: 'error', message: String(reason) || 'Unexpected error (is cors configured correctly ?)', title: 'Error' };
      },
    );
  }

  ////////////////
  /// Query helpers
  ////////////////

  ReqAddAggregationOptions(base_request: any, target: any): void {
    base_request.params.reaggregation = (target.reaggregator !== 'none') ? target.reaggregator : null;
    base_request.params.fill = target.fill;
    base_request.params.needed_overlap = (target.needed_overlap !== undefined) ? target.needed_overlap : 0;
  }

  ReqAddResourceQueryAttributes(base_request: any, resource_type: string, resource_search: string): void {
    base_request.url = 'v1/search/resource/' + resource_type;
    base_request.method = 'POST';
    if (this.isJsonQuery(resource_search)) {
      base_request.data = resource_search;
    } else {
      base_request.params.filter = resource_search;
    }
  }

  //////////////////////
  /// Utils
  //////////////////////

  async getResourceTypes(): Promise<any> {
    if (this.resource_types.length === 0) {
      this.resource_types = {};
      this.resource_types = await this._gnocchi_request<any>({ url: 'v1/resource_type' });
    }
    return this.resource_types;
  }

  async requireVersion(version: string): Promise<void> {
    // this.version is encoded as: major * 1_000_000 + minor * 1_000 + fix
    const required = this.parseVersion(version);
    if (this.version === null) {
      const result = await this._gnocchi_request<{ build?: string }>({ url: '' });
      if (result.build !== undefined) {
        this.version = this.parseVersion(result.build);
      } else {
        // Assume 3.1.0
        this.version = 3001000;
      }
    }
    if (this.version < required) {
      throw new Error(`Gnocchi >= ${version} required`);
    }
  }

  parseVersion(version: string): number {
    const v = version.split('.');
    const major = parseInt(v[0], 10);
    const minor = parseInt(v[1], 10);
    const fix   = parseInt(v[2], 10);
    if (!isNaN(major) && !isNaN(minor) && !isNaN(fix)) {
      return major * 1_000_000 + minor * 1_000 + fix;
    }
    // Assume 3.1.0
    console.warn('Gnocchi version unparsable: ' + version);
    return 3001000;
  }

  formatUnsupportedMultiValue(field: string) {
    return (value: string | string[]) => {
      if (typeof value === 'string') {
        return value;
      } else if (value.length > 1) {
        throw { message: "Templating multi value in '" + field + "' is unsupported" };
      }
      return value[0];
    };
  }

  formatLabelTemplate(value: string | string[]): string {
    return typeof value === 'string' ? value : value[0];
  }

  formatGroupBy(value: string | string[]): string {
    return typeof value === 'string' ? value : value.join(',');
  }

  formatQueryTemplate(value: string | string[]): string {
    if (typeof value === 'string') {
      return value;
    }
    const escaped = _.map(value, (v: string) => '"' + v.replace('"', '\\"') + '"');
    return '[' + escaped.join(', ') + ']';
  }

  isJsonQuery(query: string): boolean {
    return query.trim()[0] === '{';
  }

  checkMandatoryFields(target: any): boolean {
    // NOTE(sileht): double seatbelt, may be removed when query_ctrl is more robust
    const mandatory: string[] = [];
    switch (target.queryMode) {
      case 'metric':
        if (!target.metric_id) { mandatory.push('Metric ID'); }
        break;
      case 'resource':
        if (!target.resource_id) { mandatory.push('Resource ID'); }
        if (!target.metric_name) { mandatory.push('Metric regex'); }
        if (!target.aggregator || target.aggregator === this.NOT_FOUND) { mandatory.push('Aggregator'); }
        break;
      case 'dynamic_aggregates':
        if (!target.operations) { mandatory.push('Operations'); }
        break;
      case 'resource_aggregation':
      case 'resource_search':
        if (!target.resource_search) { mandatory.push('Query'); }
        if (!target.metric_name)     { mandatory.push('Metric regex'); }
        if (!target.aggregator || target.aggregator === this.NOT_FOUND) { mandatory.push('Aggregator'); }
        break;
      default:
        break;
    }
    return mandatory.length === 0;
  }

  sanitize_url(url: string): string {
    return url[url.length - 1] !== '/' ? url + '/' : url;
  }

  buildAttributeParam(value_attribute: string, display_attribute: string): string[] {
    const m1 = _.map(display_attribute.match(/\$[^\$\s{}]+/g) || [], (name: string) => name.slice(1));
    const m2 = _.map(display_attribute.match(/\${[^\$\s{}]+}/g) || [], (name: string) => name.slice(2, -1));
    return _.uniq(m1.concat(m2).concat([value_attribute]));
  }

  //////////////////////
  /// HTTP layer
  //////////////////////

  private async _gnocchi_request<T = any>(additionalOptions: Partial<GnocchiRequestOptions> & { url: string }): Promise<T> {
    if (this.keystone_endpoint !== null && this.url === null) {
      await this._keystone_auth_request();
    }

    const options: GnocchiRequestOptions = {
      method: 'GET',
      headers: this.default_headers,
      ...additionalOptions,
      url: this.url ? this.url + additionalOptions.url : additionalOptions.url,
    };

    try {
      return await this._do_fetch<T>(options);
    } catch (err: any) {
      if (err.status === 401 && this.keystone_endpoint !== null) {
        // Token expired — re-authenticate once and retry
        await this._keystone_auth_request();
        const retryOptions = { ...options, url: this.url + additionalOptions.url, headers: this.default_headers };
        return this._do_fetch<T>(retryOptions);
      }
      throw this._normalize_error(err);
    }
  }

  private async _do_fetch<T>(options: GnocchiRequestOptions): Promise<T> {
    let url = options.url;

    // Build query string from params object, supporting array values
    if (options.params) {
      const qs = new URLSearchParams();
      for (const [key, value] of Object.entries(options.params)) {
        if (value === null || value === undefined) { continue; }
        if (Array.isArray(value)) {
          value.forEach((v) => qs.append(key, String(v)));
        } else {
          qs.append(key, String(value));
        }
      }
      const qsStr = qs.toString();
      if (qsStr) { url += '?' + qsStr; }
    }

    try {
      const response = await lastValueFrom(getBackendSrv().fetch<T>({
        url,
        method: options.method || 'GET',
        headers: options.headers ?? this.default_headers,
        data: options.data,
        credentials: this.withCredentials ? 'include' : 'same-origin',
      }));
      return response.data;
    } catch (err: any) {
      if (err.status !== undefined) {
        throw { status: err.status, statusText: err.statusText, data: err.data };
      }
      throw { message: `Gnocchi is unreachable or CORS is misconfigured (detail: ${err})` };
    }
  }

  private async _keystone_auth_request(): Promise<void> {
    const authBody = {
      auth: {
        identity: {
          methods: ['password'],
          password: {
            user: {
              name: this.username,
              password: this.password,
              domain: { id: this.domain },
            },
          },
        },
        scope: {
          project: {
            domain: { id: this.domain },
            name: this.project,
          },
        },
      },
    };

    let response: any;
    try {
      response = await lastValueFrom(getBackendSrv().fetch<any>({
        url: this.keystone_endpoint + 'v3/auth/tokens',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: authBody,
      }));
    } catch (err: any) {
      if (err.status !== undefined) {
        let message = `Keystone error: (${err.status} ${err.statusText})`;
        if (err.data?.error?.message) {
          message += ' ' + err.data.error.message;
        }
        throw { message };
      }
      throw { message: 'Keystone is unreachable or CORS is misconfigured.' };
    }

    const h = response.headers;
    const token = typeof h?.get === 'function' ? h.get('x-subject-token') : h?.['x-subject-token'];
    this.default_headers['X-Auth-Token'] = token ?? '';

    let gnocchiFound = false;
    for (const service of response.data.token.catalog as any[]) {
      if (service.type === 'metric') {
        for (const endpoint of service.endpoints as any[]) {
          if (endpoint.interface === 'public') {
            gnocchiFound = true;
            break;
          }
        }
        break;
      }
    }

    if (!gnocchiFound) {
      throw { message: "'metric' endpoint not found in Keystone catalog" };
    }

    // Stay on the relative proxy base so all Gnocchi requests go through the same
    // /api/datasources/proxy/uid/<uid>/ path. Apache ProxyPassMatch then routes
    // /v1/* to Gnocchi server-side. Using the catalog's direct URL would make the
    // browser call Gnocchi directly, causing CORS and mixed-content failures.
    this.url = this.keystone_endpoint;
  }

  private _normalize_error(err: any): GnocchiError {
    if (err.message) { return err; }
    if (err.status === 0) { return { ...err, message: 'Gnocchi connection failed' }; }
    if (err.status >= 300 && err.status < 500 && err.data?.message) {
      const cleaned = err.data.message
        .replace(/[^<]*<br \/><br \/>/gm, '')
        .replace(/<br \/>/g, '\n')
        .replace(/<[^>]+>/gm, '')
        .trim();
      return { ...err, data: { ...err.data, message: cleaned } };
    }
    return err;
  }
}
