// Minimal stub of @grafana/data for unit tests.
export class DataSourceApi {
  name: string;
  id: number;
  type: string;
  uid: string;
  constructor(instanceSettings: any) {
    this.name = instanceSettings.name;
    this.id = instanceSettings.id || 0;
    this.type = instanceSettings.type || '';
    this.uid = instanceSettings.uid || '';
  }
}

export type DataSourceInstanceSettings<T = any> = any;
export type DataQueryRequest<T = any> = any;
export type DataQueryResponse = any;
export type MetricFindValue = { text: string; value?: string | number };
export type DataQuery = { refId: string };
export type DataSourceJsonData = Record<string, any>;
