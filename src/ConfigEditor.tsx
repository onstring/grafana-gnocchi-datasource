import React from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { Alert, DataSourceHttpSettings, InlineFormLabel, Input, Select } from '@grafana/ui';
import { GnocchiDataSourceOptions } from './types';

type Props = DataSourcePluginOptionsEditorProps<GnocchiDataSourceOptions>;

const AUTH_MODES = [
  { label: 'noauth', value: 'noauth' },
  { label: 'token', value: 'token' },
  { label: 'keystone', value: 'keystone' },
];

const AUTH_MODE_TOOLTIP =
  'noauth: send domain/project/user in X-*-Id headers to Gnocchi.\n' +
  'token: send the X-Auth-Token header to Gnocchi.\n' +
  'keystone: retrieve a token from Keystone using domain/project/user/password.';

export function ConfigEditor({ options, onOptionsChange }: Props) {
  const jsonData: GnocchiDataSourceOptions = options.jsonData ?? ({} as GnocchiDataSourceOptions);
  const mode = jsonData.mode || 'noauth';

  const updateJsonData = (patch: Partial<GnocchiDataSourceOptions>) => {
    onOptionsChange({ ...options, jsonData: { ...jsonData, ...patch } });
  };

  return (
    <div>
      <DataSourceHttpSettings
        defaultUrl="http://localhost:8041"
        dataSourceConfig={options}
        onChange={onOptionsChange}
      />

      {!options.basicAuth && (
        <div>
          <h3 className="page-heading">Gnocchi Details</h3>
          <div className="gf-form-group">

            <div className="gf-form-inline">
              <InlineFormLabel width={7} tooltip={AUTH_MODE_TOOLTIP}>Auth Mode</InlineFormLabel>
              <Select
                width={20}
                options={AUTH_MODES}
                value={mode}
                onChange={v => updateJsonData({ mode: v.value! })}
              />
            </div>

            {mode === 'keystone' ? (
              <Alert severity="info" title="Keystone URL">
                Enter the Keystone endpoint in the <strong>URL</strong> field under <em>HTTP settings</em> above
                (e.g. <code>http://keystone.example.com/</code>). The Gnocchi URL is discovered automatically
                from the Keystone service catalog.
              </Alert>
            ) : (
              <Alert severity="info" title="Gnocchi URL">
                Enter the Gnocchi endpoint in the <strong>URL</strong> field under <em>HTTP settings</em> above
                (e.g. <code>http://gnocchi.example.com/</code>).
              </Alert>
            )}

            {mode !== 'token' && (
              <>
                <div className="gf-form-inline">
                  <InlineFormLabel width={7}>Domain</InlineFormLabel>
                  <Input
                    value={jsonData.domain || ''}
                    placeholder="default"
                    onChange={e => updateJsonData({ domain: e.currentTarget.value })}
                  />
                </div>
                <div className="gf-form-inline">
                  <InlineFormLabel width={7}>Project</InlineFormLabel>
                  <Input
                    value={jsonData.project || ''}
                    onChange={e => updateJsonData({ project: e.currentTarget.value })}
                  />
                </div>
                <div className="gf-form-inline">
                  <InlineFormLabel width={7}>User</InlineFormLabel>
                  <Input
                    value={jsonData.username || ''}
                    onChange={e => updateJsonData({ username: e.currentTarget.value })}
                  />
                </div>

                {mode === 'keystone' && (
                  <div className="gf-form-inline">
                    <InlineFormLabel width={7}>Password</InlineFormLabel>
                    <Input
                      type="password"
                      value={jsonData.password || ''}
                      onChange={e => updateJsonData({ password: e.currentTarget.value })}
                    />
                  </div>
                )}

                {mode === 'noauth' && (
                  <div className="gf-form-inline">
                    <InlineFormLabel width={7}>Roles</InlineFormLabel>
                    <Input
                      value={jsonData.roles || ''}
                      placeholder="admin"
                      onChange={e => updateJsonData({ roles: e.currentTarget.value })}
                    />
                  </div>
                )}
              </>
            )}

            {mode === 'token' && (
              <div className="gf-form-inline">
                <InlineFormLabel width={7}>Token</InlineFormLabel>
                <Input
                  value={jsonData.token || ''}
                  onChange={e => updateJsonData({ token: e.currentTarget.value })}
                />
              </div>
            )}

          </div>
        </div>
      )}
    </div>
  );
}
