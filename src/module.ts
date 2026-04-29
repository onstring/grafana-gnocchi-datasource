import { DataSourcePlugin } from '@grafana/data';
import { GnocchiDatasource } from './datasource';
import { ConfigEditor } from './ConfigEditor';
import { QueryEditor } from './QueryEditor';

export const plugin = new DataSourcePlugin(GnocchiDatasource)
  .setConfigEditor(ConfigEditor)
  .setQueryEditor(QueryEditor);
