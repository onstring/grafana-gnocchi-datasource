import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfigEditor } from '../ConfigEditor';
import { GnocchiDataSourceOptions } from '../types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeOptions(jsonData: Partial<GnocchiDataSourceOptions> = {}, extra: Record<string, any> = {}) {
  return {
    id: 1,
    uid: 'test',
    name: 'Gnocchi',
    type: 'gnocchixyz-gnocchi-datasource',
    url: 'http://gnocchi.local/',
    basicAuth: '',
    withCredentials: false,
    access: 'proxy',
    jsonData: {
      mode: 'noauth',
      project: '',
      username: '',
      password: '',
      token: '',
      roles: '',
      domain: '',
      ...jsonData,
    } as GnocchiDataSourceOptions,
    ...extra,
  } as any;
}

// ---------------------------------------------------------------------------
// Rendering — HTTP settings always visible
// ---------------------------------------------------------------------------

describe('ConfigEditor — HTTP settings', () => {
  test('always renders DataSourceHttpSettings', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByTestId('http-settings')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Rendering — Gnocchi Details section
// ---------------------------------------------------------------------------

describe('ConfigEditor — Gnocchi Details visibility', () => {
  test('shows Gnocchi Details when basicAuth is empty', () => {
    render(<ConfigEditor options={makeOptions()} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Gnocchi Details')).toBeInTheDocument();
  });

  test('hides Gnocchi Details when basicAuth is set', () => {
    const opts = makeOptions({}, { basicAuth: 'Basic dXNlcjpwYXNz' });
    render(<ConfigEditor options={opts} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Gnocchi Details')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Rendering — noauth mode
// ---------------------------------------------------------------------------

describe('ConfigEditor — noauth mode', () => {
  test('shows domain, project, user, roles fields', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'noauth' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Domain')).toBeInTheDocument();
    expect(screen.getByText('Project')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('Roles')).toBeInTheDocument();
  });

  test('does not show Password or Token fields', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'noauth' })} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Password')).not.toBeInTheDocument();
    expect(screen.queryByText('Token')).not.toBeInTheDocument();
  });

  test('shows Gnocchi URL alert', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'noauth' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText(/Gnocchi URL/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Rendering — keystone mode
// ---------------------------------------------------------------------------

describe('ConfigEditor — keystone mode', () => {
  test('shows domain, project, user, password fields', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'keystone' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Domain')).toBeInTheDocument();
    expect(screen.getByText('Project')).toBeInTheDocument();
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('Password')).toBeInTheDocument();
  });

  test('does not show Roles or Token fields', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'keystone' })} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Roles')).not.toBeInTheDocument();
    expect(screen.queryByText('Token')).not.toBeInTheDocument();
  });

  test('shows Keystone URL alert', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'keystone' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Keystone URL')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Rendering — token mode
// ---------------------------------------------------------------------------

describe('ConfigEditor — token mode', () => {
  test('shows only the Token field', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'token' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Token')).toBeInTheDocument();
  });

  test('does not show domain, project, user, password, roles fields', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'token' })} onOptionsChange={jest.fn()} />);
    expect(screen.queryByText('Domain')).not.toBeInTheDocument();
    expect(screen.queryByText('Project')).not.toBeInTheDocument();
    expect(screen.queryByText('User')).not.toBeInTheDocument();
    expect(screen.queryByText('Password')).not.toBeInTheDocument();
    expect(screen.queryByText('Roles')).not.toBeInTheDocument();
  });

  test('shows Gnocchi URL alert', () => {
    render(<ConfigEditor options={makeOptions({ mode: 'token' })} onOptionsChange={jest.fn()} />);
    expect(screen.getByText('Gnocchi URL')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// onChange behaviour
// ---------------------------------------------------------------------------

describe('ConfigEditor — onOptionsChange', () => {
  test('updating domain merges into jsonData', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({ mode: 'noauth', domain: 'old' })} onOptionsChange={onOptionsChange} />);
    const domainInput = screen.getByPlaceholderText('default');
    fireEvent.change(domainInput, { target: { value: 'newdomain' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ domain: 'newdomain' }),
      })
    );
  });

  test('updating roles merges into jsonData', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({ mode: 'noauth' })} onOptionsChange={onOptionsChange} />);
    const rolesInput = screen.getByPlaceholderText('admin');
    fireEvent.change(rolesInput, { target: { value: 'member' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ roles: 'member' }),
      })
    );
  });

  test('switching auth mode calls onOptionsChange with new mode', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({ mode: 'noauth' })} onOptionsChange={onOptionsChange} />);
    const modeSelect = screen.getByTestId('select');
    fireEvent.change(modeSelect, { target: { value: 'token' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ mode: 'token' }),
      })
    );
  });

  test('updating token merges into jsonData', () => {
    const onOptionsChange = jest.fn();
    render(<ConfigEditor options={makeOptions({ mode: 'token' })} onOptionsChange={onOptionsChange} />);
    // There's only one text input in token mode
    const inputs = screen.getAllByRole('textbox');
    fireEvent.change(inputs[0], { target: { value: 'my-token-value' } });
    expect(onOptionsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        jsonData: expect.objectContaining({ token: 'my-token-value' }),
      })
    );
  });

  test('does not mutate the original options object', () => {
    const onOptionsChange = jest.fn();
    const opts = makeOptions({ mode: 'noauth', domain: 'original' });
    render(<ConfigEditor options={opts} onOptionsChange={onOptionsChange} />);
    const domainInput = screen.getByPlaceholderText('default');
    fireEvent.change(domainInput, { target: { value: 'changed' } });
    // original must be untouched
    expect(opts.jsonData.domain).toBe('original');
  });
});
