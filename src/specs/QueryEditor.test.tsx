import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryEditor } from '../QueryEditor';
import { GnocchiQuery } from '../types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockDatasource = {
  getResourceTypes: jest.fn(),
  getCompletionsCache: jest.fn(),
  GENERIC_ATTRIBUTES: ['id', 'project_id', 'user_id', 'type'],
} as any;

beforeEach(() => {
  mockDatasource.getResourceTypes.mockResolvedValue([{ name: 'instance' }, { name: 'host' }]);
  mockDatasource.getCompletionsCache.mockResolvedValue({
    aggregators: ['mean', 'sum', 'max'],
    metrics: ['cpu.util', 'disk.read'],
  });
});

function makeQuery(overrides: Partial<GnocchiQuery> = {}): GnocchiQuery {
  return {
    refId: 'A',
    queryMode: 'resource_search',
    resource_type: 'generic',
    resource_search: '{}',
    resource_id: '',
    metric_id: '',
    metric_name: 'cpu.util',
    aggregator: 'mean',
    reaggregator: 'none',
    granularity: '',
    groupby: '',
    label: '',
    operations: '',
    fill: 0,
    needed_overlap: 0,
    draw_missing_datapoint_as_zero: true,
    ...overrides,
  };
}

function renderEditor(query: Partial<GnocchiQuery>, onChange = jest.fn(), onRunQuery = jest.fn()) {
  return render(
    <QueryEditor
      query={makeQuery(query)}
      onChange={onChange}
      onRunQuery={onRunQuery}
      datasource={mockDatasource}
    />
  );
}

// All field labels render as <label>. Use selector:'label' to avoid false-positive
// matches against <option> text in the mode selector.
const label = (text: string) => screen.getByText(text, { selector: 'label' });
const queryLabel = (text: string) => screen.queryByText(text, { selector: 'label' });

// In the new InlineField-based layout, the validation state is reflected by
// data-invalid="true" on the wrapping <div data-testid="inline-field">.
function fieldIsInvalid(labelText: string): boolean {
  const lbl = screen.getByText(labelText, { selector: 'label' });
  const wrapper = lbl.closest('[data-testid="inline-field"]');
  return wrapper?.getAttribute('data-invalid') === 'true';
}

// ---------------------------------------------------------------------------
// Mode-based conditional rendering
// ---------------------------------------------------------------------------

describe('QueryEditor — dynamic_aggregates mode', () => {
  test('shows Resource type, Query editor, Operations editor, Granularity', () => {
    renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(label('Resource type')).toBeInTheDocument();
    expect(label('Query')).toBeInTheDocument();
    expect(label('Operations')).toBeInTheDocument();
    expect(label('Granularity')).toBeInTheDocument();
  });

  test('does not show Resource ID, Metric name, Metric regex, Aggregator', () => {
    renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(queryLabel('Resource ID')).not.toBeInTheDocument();
    expect(queryLabel('Metric name')).not.toBeInTheDocument();
    expect(queryLabel('Aggregator')).not.toBeInTheDocument();
    expect(queryLabel('Metric ID')).not.toBeInTheDocument();
  });

  test('shows Overlap and Fill fields', () => {
    renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(label('% needed overlap')).toBeInTheDocument();
    expect(label('Fill')).toBeInTheDocument();
  });

  test('does not show Missing datapoints switch', () => {
    renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(queryLabel('Missing datapoints as zero')).not.toBeInTheDocument();
  });

  test('shows Group By row', () => {
    renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(label('Group By')).toBeInTheDocument();
  });
});

describe('QueryEditor — resource_search mode', () => {
  test('shows Resource type, Query, Metric regex, Aggregator, Granularity', () => {
    renderEditor({ queryMode: 'resource_search' });
    expect(label('Resource type')).toBeInTheDocument();
    expect(label('Query')).toBeInTheDocument();
    expect(label('Metric regex')).toBeInTheDocument();
    expect(label('Aggregator')).toBeInTheDocument();
    expect(label('Granularity')).toBeInTheDocument();
  });

  test('does not show Resource ID, Operations, Metric ID', () => {
    renderEditor({ queryMode: 'resource_search' });
    expect(queryLabel('Resource ID')).not.toBeInTheDocument();
    expect(queryLabel('Operations')).not.toBeInTheDocument();
    expect(queryLabel('Metric ID')).not.toBeInTheDocument();
  });

  test('shows Missing datapoints switch', () => {
    renderEditor({ queryMode: 'resource_search' });
    expect(label('Missing datapoints as zero')).toBeInTheDocument();
  });

  test('does not show Group By row', () => {
    renderEditor({ queryMode: 'resource_search' });
    expect(queryLabel('Group By')).not.toBeInTheDocument();
  });
});

describe('QueryEditor — resource_aggregation mode', () => {
  test('shows Resource type, Query, Metric name, Aggregator, Reaggregator, Granularity', () => {
    renderEditor({ queryMode: 'resource_aggregation' });
    expect(label('Resource type')).toBeInTheDocument();
    expect(label('Query')).toBeInTheDocument();
    expect(label('Metric name')).toBeInTheDocument();
    expect(label('Aggregator')).toBeInTheDocument();
    expect(label('Reaggregator')).toBeInTheDocument();
    expect(label('Granularity')).toBeInTheDocument();
  });

  test('does not show Resource ID, Metric ID, Operations', () => {
    renderEditor({ queryMode: 'resource_aggregation' });
    expect(queryLabel('Resource ID')).not.toBeInTheDocument();
    expect(queryLabel('Metric ID')).not.toBeInTheDocument();
    expect(queryLabel('Operations')).not.toBeInTheDocument();
  });

  test('shows Overlap, Fill but not Missing datapoints switch', () => {
    renderEditor({ queryMode: 'resource_aggregation' });
    expect(label('% needed overlap')).toBeInTheDocument();
    expect(label('Fill')).toBeInTheDocument();
    expect(queryLabel('Missing datapoints as zero')).not.toBeInTheDocument();
  });

  test('shows Group By row', () => {
    renderEditor({ queryMode: 'resource_aggregation' });
    expect(label('Group By')).toBeInTheDocument();
  });
});

describe('QueryEditor — resource mode', () => {
  test('shows Resource type, Resource ID, Metric name, Aggregator, Granularity', () => {
    renderEditor({ queryMode: 'resource' });
    expect(label('Resource type')).toBeInTheDocument();
    expect(label('Resource ID')).toBeInTheDocument();
    expect(label('Metric name')).toBeInTheDocument();
    expect(label('Aggregator')).toBeInTheDocument();
    expect(label('Granularity')).toBeInTheDocument();
  });

  test('does not show Query editor, Operations, Metric ID', () => {
    renderEditor({ queryMode: 'resource' });
    expect(queryLabel('Query')).not.toBeInTheDocument();
    expect(queryLabel('Operations')).not.toBeInTheDocument();
    expect(queryLabel('Metric ID')).not.toBeInTheDocument();
  });

  test('shows Missing datapoints switch, not Overlap/Fill/Reaggregator', () => {
    renderEditor({ queryMode: 'resource' });
    expect(label('Missing datapoints as zero')).toBeInTheDocument();
    expect(queryLabel('Reaggregator')).not.toBeInTheDocument();
    expect(queryLabel('% needed overlap')).not.toBeInTheDocument();
    expect(queryLabel('Fill')).not.toBeInTheDocument();
  });

  test('does not show Group By row', () => {
    renderEditor({ queryMode: 'resource' });
    expect(queryLabel('Group By')).not.toBeInTheDocument();
  });
});

describe('QueryEditor — metric mode', () => {
  test('shows Metric ID, Aggregator, Granularity', () => {
    renderEditor({ queryMode: 'metric' });
    expect(label('Metric ID')).toBeInTheDocument();
    expect(label('Aggregator')).toBeInTheDocument();
    expect(label('Granularity')).toBeInTheDocument();
  });

  test('does not show Resource type, Resource ID, Query, Operations, Metric name', () => {
    renderEditor({ queryMode: 'metric' });
    expect(queryLabel('Resource type')).not.toBeInTheDocument();
    expect(queryLabel('Resource ID')).not.toBeInTheDocument();
    expect(queryLabel('Query')).not.toBeInTheDocument();
    expect(queryLabel('Operations')).not.toBeInTheDocument();
    expect(queryLabel('Metric name')).not.toBeInTheDocument();
    expect(queryLabel('Metric regex')).not.toBeInTheDocument();
  });

  test('does not show Group By row', () => {
    renderEditor({ queryMode: 'metric' });
    expect(queryLabel('Group By')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Validation — error classes on labels
// ---------------------------------------------------------------------------

describe('QueryEditor — field validation errors', () => {
  test('Metric ID field is marked invalid when metric_id is empty in metric mode', async () => {
    renderEditor({ queryMode: 'metric', metric_id: '' });
    await waitFor(() => expect(mockDatasource.getCompletionsCache).toHaveBeenCalled());
    expect(fieldIsInvalid('Metric ID')).toBe(true);
  });

  test('Metric ID field is not marked invalid when metric_id is set', async () => {
    renderEditor({ queryMode: 'metric', metric_id: 'some-id' });
    await waitFor(() => expect(mockDatasource.getCompletionsCache).toHaveBeenCalled());
    expect(fieldIsInvalid('Metric ID')).toBe(false);
  });

  test('Resource ID field is marked invalid when resource_id is empty in resource mode', async () => {
    renderEditor({ queryMode: 'resource', resource_id: '', metric_name: 'cpu', aggregator: 'mean' });
    await waitFor(() => expect(mockDatasource.getCompletionsCache).toHaveBeenCalled());
    expect(fieldIsInvalid('Resource ID')).toBe(true);
  });

  test('Operations field is marked invalid when operations is empty in dynamic_aggregates mode', async () => {
    renderEditor({ queryMode: 'dynamic_aggregates', resource_search: '{}', operations: '' });
    await waitFor(() => expect(mockDatasource.getCompletionsCache).toHaveBeenCalled());
    await waitFor(() => {
      expect(fieldIsInvalid('Operations')).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Callbacks — update vs run
// ---------------------------------------------------------------------------

describe('QueryEditor — update vs run callbacks', () => {
  test('label Input: onChange calls onChange without onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'resource_search' }, onChange, onRunQuery);
    const labelInput = screen.getByPlaceholderText('${resource_id} / $metric / $aggregation');
    fireEvent.change(labelInput, { target: { value: 'new label' } });
    expect(onChange).toHaveBeenCalled();
    expect(onRunQuery).not.toHaveBeenCalled();
  });

  test('label Input: onBlur calls onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'resource_search' }, onChange, onRunQuery);
    const labelInput = screen.getByPlaceholderText('${resource_id} / $metric / $aggregation');
    fireEvent.blur(labelInput);
    expect(onRunQuery).toHaveBeenCalled();
  });

  test('granularity Input: onChange calls onChange without onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'resource_search' }, onChange, onRunQuery);
    const granInput = screen.getByPlaceholderText('seconds');
    fireEvent.change(granInput, { target: { value: '300' } });
    expect(onChange).toHaveBeenCalled();
    expect(onRunQuery).not.toHaveBeenCalled();
  });

  test('granularity Input: onBlur calls onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'resource_search' }, onChange, onRunQuery);
    const granInput = screen.getByPlaceholderText('seconds');
    fireEvent.blur(granInput);
    expect(onRunQuery).toHaveBeenCalled();
  });

  test('resource_id Input: onBlur calls onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'resource', resource_id: 'r1', metric_name: 'cpu', aggregator: 'mean' }, onChange, onRunQuery);
    const ridInput = screen.getByPlaceholderText('resource id');
    fireEvent.blur(ridInput);
    expect(onRunQuery).toHaveBeenCalled();
  });

  test('metric_id Input: onBlur calls onRunQuery', () => {
    const onChange = jest.fn();
    const onRunQuery = jest.fn();
    renderEditor({ queryMode: 'metric', metric_id: 'abc' }, onChange, onRunQuery);
    const midInput = screen.getByPlaceholderText('metric id');
    fireEvent.blur(midInput);
    expect(onRunQuery).toHaveBeenCalled();
  });

  test('label change merges into query object without mutating original', () => {
    const original = makeQuery({ queryMode: 'resource_search', label: 'old' });
    const onChange = jest.fn();
    render(
      <QueryEditor query={original} onChange={onChange} onRunQuery={jest.fn()} datasource={mockDatasource} />
    );
    const labelInput = screen.getByPlaceholderText('${resource_id} / $metric / $aggregation');
    fireEvent.change(labelInput, { target: { value: 'new' } });
    expect(original.label).toBe('old');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ label: 'new' }));
  });
});

// ---------------------------------------------------------------------------
// GroupBy
// ---------------------------------------------------------------------------

describe('QueryEditor — GroupBy', () => {
  test('clicking + adds a new "- set me -" segment', () => {
    renderEditor({ queryMode: 'dynamic_aggregates', groupby: '' });
    const addButton = screen.getByRole('button');
    fireEvent.click(addButton);
    const asyncSelects = screen.getAllByTestId('async-select');
    expect(asyncSelects.length).toBe(1);
    expect(asyncSelects[0]).toHaveAttribute('data-value', '- set me -');
  });

  test('existing groupby segments are rendered as AsyncSelects', () => {
    renderEditor({ queryMode: 'dynamic_aggregates', groupby: 'host,region' });
    const asyncSelects = screen.getAllByTestId('async-select');
    expect(asyncSelects.length).toBe(2);
    expect(asyncSelects[0]).toHaveAttribute('data-value', 'host');
    expect(asyncSelects[1]).toHaveAttribute('data-value', 'region');
  });

  test('GroupBy row only shows for dynamic_aggregates and resource_aggregation', () => {
    const { rerender } = renderEditor({ queryMode: 'dynamic_aggregates' });
    expect(label('Group By')).toBeInTheDocument();

    rerender(
      <QueryEditor
        query={makeQuery({ queryMode: 'resource_aggregation' })}
        onChange={jest.fn()} onRunQuery={jest.fn()} datasource={mockDatasource}
      />
    );
    expect(label('Group By')).toBeInTheDocument();

    rerender(
      <QueryEditor
        query={makeQuery({ queryMode: 'resource_search' })}
        onChange={jest.fn()} onRunQuery={jest.fn()} datasource={mockDatasource}
      />
    );
    expect(queryLabel('Group By')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// DEFAULT_QUERY fallback
// ---------------------------------------------------------------------------

describe('QueryEditor — DEFAULT_QUERY fallback', () => {
  test('renders without crashing when query has only refId', () => {
    render(
      <QueryEditor
        query={{ refId: 'A' } as any}
        onChange={jest.fn()} onRunQuery={jest.fn()} datasource={mockDatasource}
      />
    );
    // Defaults to resource_search mode
    expect(label('Query type')).toBeInTheDocument();
    expect(label('Query')).toBeInTheDocument();
  });
});
