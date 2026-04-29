import React, { useCallback, useEffect, useState } from 'react';
import { QueryEditorProps, SelectableValue } from '@grafana/data';
import {
  AsyncSelect,
  Button,
  CodeEditor,
  InlineFormLabel,
  Input,
  Select,
  Switch,
} from '@grafana/ui';
import { GnocchiDatasource } from './datasource';
import { GnocchiQuery, GnocchiDataSourceOptions } from './types';

type Props = QueryEditorProps<GnocchiDatasource, GnocchiQuery, GnocchiDataSourceOptions>;
type QueryMode = GnocchiQuery['queryMode'];

// ---------------------------------------------------------------------------
// Static option lists
// ---------------------------------------------------------------------------

const QUERY_MODES: Array<SelectableValue<QueryMode>> = [
  { label: 'Dynamic aggregates (Recommended)', value: 'dynamic_aggregates' },
  { label: 'Resource search', value: 'resource_search' },
  { label: 'Resource search (aggregated measurements)', value: 'resource_aggregation' },
  { label: 'Resource ID and metric name (deprecated)', value: 'resource' },
  { label: 'Metric ID', value: 'metric' },
];

const REAGGREGATORS: Array<SelectableValue<string>> = [
  'none', 'mean', 'sum', 'min', 'max', 'std', 'median', 'first', 'last',
  'count', 'rate:last', '5pct', '10pct', '90pct', '95pct',
].map(v => ({ label: v, value: v }));

const DEFAULT_QUERY: Partial<GnocchiQuery> = {
  queryMode: 'resource_search',
  resource_type: 'generic',
  resource_search: '',
  resource_id: '',
  metric_id: '',
  metric_name: '',
  aggregator: '',
  reaggregator: 'none',
  granularity: '',
  groupby: '',
  label: '',
  operations: '',
  fill: 0,
  needed_overlap: 0,
  draw_missing_datapoint_as_zero: true,
};

// ---------------------------------------------------------------------------
// Validation — mirrors ValidateTarget() from query_ctrl.ts
// ---------------------------------------------------------------------------

function validateQuery(query: GnocchiQuery, cacheReady: boolean): string[] {
  const errors: string[] = [];
  switch (query.queryMode) {
    case 'metric':
      if (!query.metric_id) { errors.push('metric_id'); }
      break;
    case 'resource':
      if (!query.resource_id) { errors.push('resource_id'); }
      if (!query.metric_name) { errors.push('metric_name'); }
      if (!query.aggregator || query.aggregator === 'none found') { errors.push('aggregator'); }
      break;
    case 'dynamic_aggregates':
      if (!query.resource_search || !cacheReady) { errors.push('query'); }
      if (!query.operations) { errors.push('operations'); }
      break;
    case 'resource_aggregation':
    case 'resource_search':
      if (!query.resource_search || !cacheReady) { errors.push('query'); }
      if (!query.metric_name || query.metric_name === 'none found') { errors.push('metric_name'); }
      if (!query.aggregator || query.aggregator === 'none found') { errors.push('aggregator'); }
      break;
    default:
      break;
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function QueryEditor({ query, onChange, onRunQuery, datasource }: Props) {
  const q: GnocchiQuery = { ...DEFAULT_QUERY, ...query } as GnocchiQuery;

  const [resourceTypes, setResourceTypes] = useState<string[]>(['generic']);
  const [aggregators, setAggregators] = useState<string[]>([]);
  const [metrics, setMetrics] = useState<string[]>([]);
  // groupby is stored comma-separated in query.groupby; we parse it for the UI
  const [groupbySegments, setGroupbySegments] = useState<string[]>(
    q.groupby ? q.groupby.split(',').filter(Boolean) : [],
  );

  // Load resource types once on mount
  useEffect(() => {
    datasource.getResourceTypes().then((results: any[]) => {
      const names = ['generic', ...results.filter((r: any) => r.name !== 'generic').map((r: any) => r.name)];
      setResourceTypes(names);
    }).catch(() => {});
  }, [datasource]);

  // Refresh completion cache when query shape changes
  useEffect(() => {
    datasource.getCompletionsCache(q, null).then((cache: any) => {
      setAggregators(cache?.aggregators ?? []);
      setMetrics(cache?.metrics ?? []);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.queryMode, q.resource_type, q.resource_search, q.metric_name, q.metric_id, q.resource_id, datasource]);

  // Keep groupby segments in sync when groupby field changes externally
  useEffect(() => {
    setGroupbySegments(q.groupby ? q.groupby.split(',').filter(Boolean) : []);
  }, [q.groupby]);

  // update: apply partial diff but don't run the query
  const update = useCallback((partial: Partial<GnocchiQuery>) => {
    onChange({ ...q, ...partial });
  }, [q, onChange]);

  // run: apply partial diff and execute the query
  const run = useCallback((partial: Partial<GnocchiQuery>) => {
    onChange({ ...q, ...partial });
    onRunQuery();
  }, [q, onChange, onRunQuery]);

  const errors = validateQuery(q, aggregators.length > 0);
  const hasError = (field: string) => errors.includes(field);
  const isMode = (...modes: QueryMode[]) => modes.includes(q.queryMode);

  // -------------------------------------------------------------------------
  // GroupBy helpers
  // -------------------------------------------------------------------------

  const updateGroupBy = (segments: string[]) => {
    const value = segments.filter(s => s && s !== '- set me -').join(',');
    run({ groupby: value });
  };

  const handleSetGroupBy = (index: number, option: SelectableValue<string>) => {
    const val = option?.value ?? '';
    const next = [...groupbySegments];
    if (!val || val === '- remove me -') {
      next.splice(index, 1);
    } else {
      next[index] = val;
    }
    setGroupbySegments(next);
    updateGroupBy(next);
  };

  const handleAddGroupBy = () => {
    if (!groupbySegments.includes('- set me -')) {
      setGroupbySegments(prev => [...prev, '- set me -']);
    }
  };

  const loadGroupByOptions = async (index: number): Promise<Array<SelectableValue<string>>> => {
    const allTypes: any[] = await datasource.getResourceTypes();
    const idx = allTypes.findIndex((rt: any) => rt.name === q.resource_type);
    const attrs = [
      ...datasource.GENERIC_ATTRIBUTES,
      ...(idx >= 0 ? Object.keys(allTypes[idx].attributes || {}) : []),
    ].filter(a => a === groupbySegments[index] || !groupbySegments.includes(a));
    attrs.sort();
    return ['- remove me -', ...attrs].map(a => ({ label: a, value: a }));
  };

  // -------------------------------------------------------------------------
  // Select option lists (from cache)
  // -------------------------------------------------------------------------

  const aggregatorOptions: Array<SelectableValue<string>> = aggregators.map(a => ({ label: a, value: a }));
  const metricOptions: Array<SelectableValue<string>> = metrics.map(m => ({ label: m, value: m }));

  const showGroupBy = isMode('dynamic_aggregates') || isMode('resource_aggregation');

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div>
      {/* Row 1 — Query type */}
      <div className="gf-form-inline">
        <InlineFormLabel width={10}>Query type</InlineFormLabel>
        <Select
          width={32}
          options={QUERY_MODES}
          value={q.queryMode}
          onChange={v => run({ queryMode: v.value! })}
        />
      </div>

      {/* Row 2 — Resource type + resource_id / query / groupby */}
      <div className="gf-form-inline">
        {!isMode('metric') && (
          <>
            <InlineFormLabel width={10}>Resource type</InlineFormLabel>
            <Select
              width={20}
              options={resourceTypes.map(t => ({ label: t, value: t }))}
              value={q.resource_type}
              onChange={v => run({ resource_type: v.value! })}
            />
          </>
        )}

        {isMode('resource') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('resource_id') ? 'gf-form-label--error' : ''}
            >
              Resource ID
            </InlineFormLabel>
            <Input
              value={q.resource_id || ''}
              placeholder="resource id"
              spellCheck={false}
              onChange={e => update({ resource_id: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </>
        )}

        {isMode('resource_search', 'resource_aggregation', 'dynamic_aggregates') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('query') ? 'gf-form-label--error' : ''}
            >
              Query
            </InlineFormLabel>
            <CodeEditor
              height={80}
              language="plaintext"
              value={q.resource_search || ''}
              onBlur={v => run({ resource_search: v })}
              showMiniMap={false}
              showLineNumbers={false}
            />
          </>
        )}
      </div>

      {/* GroupBy row — only for dynamic_aggregates and resource_aggregation */}
      {showGroupBy && (
        <div className="gf-form-inline">
          <InlineFormLabel width={10}>Group By</InlineFormLabel>
          {groupbySegments.map((seg, i) => (
            <AsyncSelect
              key={i}
              width={16}
              value={{ label: seg, value: seg }}
              loadOptions={() => loadGroupByOptions(i)}
              defaultOptions
              onChange={v => handleSetGroupBy(i, v)}
            />
          ))}
          <Button variant="secondary" size="sm" icon="plus" onClick={handleAddGroupBy} />
        </div>
      )}

      {/* Row 3 — metric_id / operations / metric_name / aggregator / granularity */}
      <div className="gf-form-inline">
        {isMode('metric') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('metric_id') ? 'gf-form-label--error' : ''}
            >
              Metric ID
            </InlineFormLabel>
            <Input
              value={q.metric_id || ''}
              placeholder="metric id"
              spellCheck={false}
              onChange={e => update({ metric_id: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </>
        )}

        {isMode('dynamic_aggregates') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('operations') ? 'gf-form-label--error' : ''}
            >
              Operations
            </InlineFormLabel>
            <CodeEditor
              height={80}
              language="plaintext"
              value={q.operations || ''}
              onBlur={v => run({ operations: v })}
              showMiniMap={false}
              showLineNumbers={false}
            />
          </>
        )}

        {isMode('resource', 'resource_search', 'resource_aggregation') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('metric_name') ? 'gf-form-label--error' : ''}
            >
              {isMode('resource_search') ? 'Metric regex' : 'Metric name'}
            </InlineFormLabel>
            <Select
              width={20}
              options={metricOptions}
              value={q.metric_name || null}
              allowCustomValue
              onChange={v => run({ metric_name: String(v.value ?? '') })}
            />
          </>
        )}

        {!isMode('dynamic_aggregates') && (
          <>
            <InlineFormLabel
              width={10}
              className={hasError('aggregator') ? 'gf-form-label--error' : ''}
            >
              Aggregator
            </InlineFormLabel>
            <Select
              width={16}
              options={aggregatorOptions}
              value={q.aggregator || null}
              onChange={v => run({ aggregator: String(v.value ?? '') })}
            />
          </>
        )}

        <InlineFormLabel width={10}>Granularity</InlineFormLabel>
        <Input
          width={10}
          value={q.granularity || ''}
          placeholder="seconds"
          onChange={e => update({ granularity: e.currentTarget.value })}
          onBlur={() => onRunQuery()}
        />
      </div>

      {/* Row 4 — reaggregator / overlap / fill / missing-datapoints */}
      <div className="gf-form-inline">
        {isMode('resource_aggregation') && (
          <>
            <InlineFormLabel width={10}>Reaggregator</InlineFormLabel>
            <Select
              width={16}
              options={REAGGREGATORS}
              value={q.reaggregator || 'none'}
              onChange={v => run({ reaggregator: String(v.value ?? 'none') })}
            />
          </>
        )}

        {isMode('resource_aggregation', 'dynamic_aggregates') && (
          <>
            <InlineFormLabel width={20}>% of needed overlap</InlineFormLabel>
            <Input
              width={8}
              value={String(q.needed_overlap ?? 0)}
              placeholder="0"
              onChange={e => update({ needed_overlap: Number(e.currentTarget.value) })}
              onBlur={() => onRunQuery()}
            />
            <InlineFormLabel width={5}>Fill</InlineFormLabel>
            <Input
              width={8}
              value={String(q.fill ?? 0)}
              placeholder="0"
              onChange={e => update({ fill: Number(e.currentTarget.value) })}
              onBlur={() => onRunQuery()}
            />
          </>
        )}

        {!isMode('resource_aggregation', 'dynamic_aggregates') && (
          <>
            <InlineFormLabel width={22}>Missing datapoints as zero</InlineFormLabel>
            <Switch
              value={q.draw_missing_datapoint_as_zero ?? true}
              onChange={e => run({ draw_missing_datapoint_as_zero: e.currentTarget.checked })}
            />
          </>
        )}
      </div>

      {/* Row 5 — Label */}
      <div className="gf-form-inline">
        <InlineFormLabel width={10}>Label</InlineFormLabel>
        <Input
          value={q.label || ''}
          placeholder="${resource_id} / $metric / $aggregation"
          onChange={e => update({ label: e.currentTarget.value })}
          onBlur={() => onRunQuery()}
        />
      </div>
    </div>
  );
}
