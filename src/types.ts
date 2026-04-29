import { DataQuery, DataSourceJsonData } from '@grafana/data';

export interface GnocchiQuery extends DataQuery {
  queryMode: 'resource_search' | 'resource_aggregation' | 'resource' | 'metric' | 'dynamic_aggregates';
  resource_type: string;
  resource_search: string;
  resource_id: string;
  metric_id: string;
  metric_name: string;
  aggregator: string;
  reaggregator: string;
  granularity: string;
  groupby: string;
  label: string;
  operations: string;
  fill: number;
  needed_overlap: number;
  draw_missing_datapoint_as_zero: boolean;
  ready_metric?: boolean;
}

export interface GnocchiDataSourceOptions extends DataSourceJsonData {
  mode: string;
  project: string;
  username: string;
  // NOTE: password and token should migrate to secureJsonData; kept here for backwards compat
  password: string;
  token: string;
  roles: string;
  domain: string;
}
