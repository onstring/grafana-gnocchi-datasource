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

// Non-sensitive datasource configuration. Stored in Grafana's data_source.json_data
// (cleartext, readable by anyone with datasource read permission).
export interface GnocchiDataSourceOptions extends DataSourceJsonData {
  project: string;
  username: string;
  domain: string;
  // Optional. When the Keystone catalog returns multiple Gnocchi endpoints
  // (one per region), this picks which one the backend should use. If empty,
  // the backend falls back to the first public 'metric' endpoint it finds.
  region?: string;
  // Legacy field — kept on the type so reads of pre-existing datasources don't
  // throw, but the only supported mode is now 'keystone'. Backend ignores it.
  mode?: string;
}

// Encrypted credentials. Stored in Grafana's data_source.secure_json_data
// and only ever decrypted server-side (never sent to the browser).
export interface GnocchiSecureJsonData {
  password?: string;
}
