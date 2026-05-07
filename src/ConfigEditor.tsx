import React from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import {
  Alert,
  DataSourceHttpSettings,
  InlineField,
  InlineFieldRow,
  Input,
  SecretInput,
} from '@grafana/ui';
import { GnocchiDataSourceOptions, GnocchiSecureJsonData } from './types';

type Props = DataSourcePluginOptionsEditorProps<GnocchiDataSourceOptions, GnocchiSecureJsonData>;

const LABEL_WIDTH = 16;

export function ConfigEditor({ options, onOptionsChange }: Props) {
  const jsonData: GnocchiDataSourceOptions = options.jsonData ?? ({} as GnocchiDataSourceOptions);
  const secureJsonData: GnocchiSecureJsonData = (options.secureJsonData ?? {}) as GnocchiSecureJsonData;
  const secureJsonFields = options.secureJsonFields ?? {};

  const updateJsonData = (patch: Partial<GnocchiDataSourceOptions>) => {
    onOptionsChange({ ...options, jsonData: { ...jsonData, ...patch } });
  };

  const onPasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onOptionsChange({
      ...options,
      secureJsonData: { ...secureJsonData, password: e.currentTarget.value },
    });
  };

  const onPasswordReset = () => {
    onOptionsChange({
      ...options,
      secureJsonFields: { ...secureJsonFields, password: false },
      secureJsonData: { ...secureJsonData, password: '' },
    });
  };

  return (
    <div>
      <DataSourceHttpSettings
        defaultUrl="http://keystone.local:5000"
        dataSourceConfig={options}
        onChange={onOptionsChange}
      />

      {!options.basicAuth && (
        <div>
          <h3 className="page-heading">Keystone Authentication</h3>
          <div className="gf-form-group">
            <Alert severity="info" title="Keystone URL">
              Enter the Keystone endpoint in the <strong>URL</strong> field under <em>HTTP settings</em> above
              (e.g. <code>http://keystone.example.com:5000/</code>). The Gnocchi URL is discovered automatically
              from the Keystone service catalog by the backend; the password is encrypted at rest.
            </Alert>

            <InlineFieldRow>
              <InlineField label="Domain" labelWidth={LABEL_WIDTH} grow>
                <Input
                  value={jsonData.domain || ''}
                  placeholder="default"
                  onChange={e => updateJsonData({ domain: e.currentTarget.value })}
                />
              </InlineField>
            </InlineFieldRow>

            <InlineFieldRow>
              <InlineField label="Project" labelWidth={LABEL_WIDTH} grow>
                <Input
                  value={jsonData.project || ''}
                  placeholder="admin"
                  onChange={e => updateJsonData({ project: e.currentTarget.value })}
                />
              </InlineField>
            </InlineFieldRow>

            <InlineFieldRow>
              <InlineField label="User" labelWidth={LABEL_WIDTH} grow>
                <Input
                  value={jsonData.username || ''}
                  onChange={e => updateJsonData({ username: e.currentTarget.value })}
                />
              </InlineField>
            </InlineFieldRow>

            <InlineFieldRow>
              <InlineField
                label="Region"
                labelWidth={LABEL_WIDTH}
                grow
                tooltip="Optional. When Keystone exposes multiple Gnocchi endpoints (one per region), pick which one to use. Leave blank to use the first 'metric' endpoint with public interface."
              >
                <Input
                  value={jsonData.region || ''}
                  placeholder="(any)"
                  onChange={e => updateJsonData({ region: e.currentTarget.value })}
                />
              </InlineField>
            </InlineFieldRow>

            <InlineFieldRow>
              <InlineField label="Password" labelWidth={LABEL_WIDTH} grow>
                <SecretInput
                  isConfigured={!!secureJsonFields.password}
                  value={secureJsonData.password || ''}
                  placeholder="Keystone password"
                  onChange={onPasswordChange}
                  onReset={onPasswordReset}
                />
              </InlineField>
            </InlineFieldRow>
          </div>
        </div>
      )}
    </div>
  );
}
