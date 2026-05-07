import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfigEditor } from '../ConfigEditor';
import { GnocchiDataSourceOptions, GnocchiSecureJsonData } from '../types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
//
// PR2 architecture: Keystone is the only supported auth mode. Password lives
// in secureJsonData and is never sent to the browser once configured. The
// ConfigEditor renders a SecretInput that shows a "configured" placeholder
// + reset button when secureJsonFields.password is true.

function makeOptions(
  jsonData: Partial<GnocchiDataSourceOptions> = {},
  secureJsonData: Partial<GnocchiSecureJsonData> = {},
  secureJsonFields: Record<string, boolean> = {},
  extra: Record<string, any> = {},
) {
  return {
    id: 1,
    uid: 'test',
    name: 'Gnocchi',
    type: 'gnocchixyz-gnocchi-datasource',
    url: 'http://keystone.local/',
    basicAuth: '',
    withCredentials: false,
    access: 'proxy',
    jsonData: {
      project: '',
      username: '',
      domain: '',
      ...jsonData,
    } as GnocchiDataSourceOptions,
    secureJsonData,
    secureJsonFields,
    ...extra,
  } as any;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe('ConfigEditor — HTTP settings', () => {
  test('always renders DataSourceHttpSettings', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByTestId('http-settings')).toBeInTheDocument();
  });
});

describe('ConfigEditor — Keystone Authentication section', () => {
  test('shows the section when basicAuth is empty', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Keystone Authentication')).toBeInTheDocument();
  });

  test('hides the section when basicAuth is set', () => {
    const opts = makeOptions({}, {}, {}, { basicAuth: 'Basic dXNlcjpwYXNz' });
    render(<ConfigEditor options={opts} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Keystone Authentication')).not.toBeInTheDocument();
  });

  test('shows domain, project, user, region and password fields', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Domain')).toBeInTheDocument();
    expect(screen.getByText('Project')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('Region')).toBeInTheDocument();
    expect(screen.getByText('Password')).toBeInTheDocument();
  });

  test('updating region merges into jsonData.region', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions()} onOptionsChange={onOptionsChange} />);
    fireEvent.change(screen.getByPlaceholderText('(any)'), { target: { value: 'RegionOne' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ region: 'RegionOne' }),
      })
    );
  });

  test('does not show legacy Token / Roles / mode-selector fields', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Token')).not.toBeInTheDocument();
    expect(screen.queryByText('Roles')).not.toBeInTheDocument();
    expect(screen.queryByText('Auth Mode')).not.toBeInTheDocument();
    // No mode <Select> rendered
    expect(screen.queryByTestId('select')).not.toBeInTheDocument();
  });

  test('shows the Keystone URL alert with backend-discovery wording', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Keystone URL')).toBeInTheDocument();
    // The body explicitly references the backend doing catalog discovery
    expect(screen.getByText(/backend/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Password — SecretInput state
// ---------------------------------------------------------------------------

describe('ConfigEditor — password / SecretInput', () => {
  test('renders editable input when password is not yet configured', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByPlaceholderText('Keystone password')).toBeInTheDocument();
    // No reset button until configured
    expect(screen.queryByTestId('secret-reset')).not.toBeInTheDocument();
  });

  test('renders the configured placeholder + reset button when secureJsonFields.password is true', () => {
    render(
      <ConfigEditor
        options={makeOptions({}, {}, { password: true })}
        onOptionsChange={jest.fn()}
      />
    );
    expect(screen.getByTestId('secret-reset')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Keystone password')).not.toBeInTheDocument();
  });

  test('typing into the password field merges into secureJsonData (not jsonData)', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions()} onOptionsChange={onOptionsChange} />);
    const input = screen.getByPlaceholderText('Keystone password');
    fireEvent.change(input, { target: { value: 'super-secret' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        secureJsonData: expect.objectContaining({ password: 'super-secret' }),
      })
    );
    // Crucially: password must NOT have been written into jsonData
    const lastCall = onOptionsChange.mock.calls[onOptionsChange.mock.calls.length - 1][0];
    expect((lastCall.jsonData as any).password).toBeUndefined();
  });

  test('clicking reset clears secureJsonData.password and flips secureJsonFields.password to false', () => {
    const onOptionsChange = jest.fn();
    render(
      <ConfigEditor
        options={makeOptions({}, { password: 'old' }, { password: true })}
        onOptionsChange={onOptionsChange}
      />
    );
    fireEvent.click(screen.getByTestId('secret-reset'));
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        secureJsonFields: expect.objectContaining({ password: false }),
        secureJsonData: expect.objectContaining({ password: '' }),
      })
    );
  });
});

// ---------------------------------------------------------------------------
// Non-secret field updates (jsonData)
// ---------------------------------------------------------------------------

describe('ConfigEditor — onOptionsChange for jsonData fields', () => {
  test('updating domain merges into jsonData', () => {
    const onOptionsChange = jest.fn();
    render(
      <ConfigEditor options={makeOptions({ domain: 'old' })} onOptionsChange={onOptionsChange} />
    );
    fireEvent.change(screen.getByPlaceholderText('default'), { target: { value: 'newdomain' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ domain: 'newdomain' }),
      })
    );
  });

  test('does not mutate the original options object', () => {
    const onOptionsChange = jest.fn();
    const opts = makeOptions({ domain: 'original' });
    render(<ConfigEditor options={opts} onOptionsChange={onOptionsChange} />);
    fireEvent.change(screen.getByPlaceholderText('default'), { target: { value: 'changed' } });
    expect(opts.jsonData.domain).toBe('original');
  });
});
