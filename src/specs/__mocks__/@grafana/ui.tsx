import React from 'react';

export const DataSourceHttpSettings = ({ dataSourceConfig }: any) => (
  <div data-testid="http-settings" data-url={dataSourceConfig?.url} />
);

export const InlineFormLabel = ({ children, className, tooltip }: any) => (
  <label className={className ?? ''}>{children}</label>
);

export const Input = ({ value, onChange, onBlur, placeholder, type, 'data-testid': testId }: any) => (
  <input
    data-testid={testId}
    value={value ?? ''}
    placeholder={placeholder}
    type={type || 'text'}
    onChange={onChange}
    onBlur={onBlur}
  />
);

export const Select = ({ value, options, onChange, width }: any) => (
  <select
    data-testid="select"
    value={value ?? ''}
    onChange={e => onChange({ value: e.target.value })}
  >
    {options?.map((o: any) => (
      <option key={o.value} value={o.value}>{o.label}</option>
    ))}
  </select>
);

export const Switch = ({ value, onChange }: any) => (
  <input type="checkbox" checked={!!value} onChange={onChange} />
);

export const AsyncSelect = ({ value, onChange, loadOptions, defaultOptions }: any) => (
  <div data-testid="async-select" data-value={value?.value} />
);

export const Button = ({ children, onClick, icon }: any) => (
  <button onClick={onClick}>{icon}{children}</button>
);

export const Alert = ({ children, title, severity }: any) => (
  <div data-testid="alert" data-severity={severity}>
    {title && <strong>{title}</strong>}
    {children}
  </div>
);

export const CodeEditor = ({ value, onBlur, height, language }: any) => (
  <textarea
    data-testid="code-editor"
    data-language={language}
    defaultValue={value}
    onBlur={e => onBlur?.(e.target.value)}
  />
);
