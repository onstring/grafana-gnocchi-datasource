import React, { useCallback, useEffect, useState } from 'react';
import { QueryEditorProps, SelectableValue } from '@grafana/data';
import {
  AsyncSelect,
  Button,
  InlineField,
  InlineFieldRow,
  Input,
  Select,
  Switch,
  TextArea,
} from '@grafana/ui';
import { GnocchiDatasource } from './datasource';
import { GnocchiQuery, GnocchiDataSourceOptions } from './types';

type Props = QueryEditorProps<GnocchiDatasource, GnocchiQuery, GnocchiDataSourceOptions>;
type QueryMode = GnocchiQuery['queryMode'];

const LABEL_WIDTH = 18;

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
// Validation — mirrors ValidateTarget() from the former Angular query controller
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
  const [groupbySegments, setGroupbySegments] = useState<string[]>(
    q.groupby ? q.groupby.split(',').filter(Boolean) : [],
  );

  useEffect(() => {
    datasource.getResourceTypes().then((results: any[]) => {
      const names = ['generic', ...results.filter((r: any) => r.name !== 'generic').map((r: any) => r.name)];
      setResourceTypes(names);
    }).catch(() => {});
  }, [datasource]);

  useEffect(() => {
    datasource.getCompletionsCache(q, null).then((cache: any) => {
      setAggregators(cache?.aggregators ?? []);
      setMetrics(cache?.metrics ?? []);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.queryMode, q.resource_type, q.resource_search, q.metric_name, q.metric_id, q.resource_id, datasource]);

  useEffect(() => {
    setGroupbySegments(q.groupby ? q.groupby.split(',').filter(Boolean) : []);
  }, [q.groupby]);

  const update = useCallback((partial: Partial<GnocchiQuery>) => {
    onChange({ ...q, ...partial });
  }, [q, onChange]);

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
  const showQueryEditor = isMode('resource_search', 'resource_aggregation', 'dynamic_aggregates');

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div>
      {/* Query type */}
      <InlineFieldRow>
        <InlineField label="Query type" labelWidth={LABEL_WIDTH} grow>
          <Select
            options={QUERY_MODES}
            value={q.queryMode}
            onChange={v => run({ queryMode: v.value! })}
          />
        </InlineField>
      </InlineFieldRow>

      {/* Resource type — its own row so it doesn't collide with the multi-line Query editor */}
      {!isMode('metric') && (
        <InlineFieldRow>
          <InlineField label="Resource type" labelWidth={LABEL_WIDTH} grow>
            <Select
              options={resourceTypes.map(t => ({ label: t, value: t }))}
              value={q.resource_type}
              onChange={v => run({ resource_type: v.value! })}
            />
          </InlineField>
        </InlineFieldRow>
      )}

      {/* Resource ID (for queryMode=resource only) */}
      {isMode('resource') && (
        <InlineFieldRow>
          <InlineField
            label="Resource ID"
            labelWidth={LABEL_WIDTH}
            grow
            invalid={hasError('resource_id')}
          >
            <Input
              value={q.resource_id || ''}
              placeholder="resource id"
              spellCheck={false}
              onChange={e => update({ resource_id: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </InlineField>
        </InlineFieldRow>
      )}

      {/* Query (search filter / aggregates expression) — full-width row */}
      {showQueryEditor && (
        <InlineFieldRow>
          <InlineField
            label="Query"
            labelWidth={LABEL_WIDTH}
            grow
            invalid={hasError('query')}
            tooltip='Gnocchi resource search filter. Either a JSON object (e.g. {"=": {"type": "generic"}}) or a simple key=value expression.'
          >
            <TextArea
              rows={3}
              spellCheck={false}
              value={q.resource_search || ''}
              placeholder={`original_resource_id='global-stats'   or   {"=": {"type": "generic"}}`}
              onChange={e => update({ resource_search: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </InlineField>
        </InlineFieldRow>
      )}

      {/* GroupBy */}
      {showGroupBy && (
        <InlineFieldRow>
          <InlineField label="Group By" labelWidth={LABEL_WIDTH}>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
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
              <Button variant="secondary" size="sm" icon="plus" aria-label="Add group by" onClick={handleAddGroupBy} />
            </div>
          </InlineField>
        </InlineFieldRow>
      )}

      {/* Metric ID (for queryMode=metric only) */}
      {isMode('metric') && (
        <InlineFieldRow>
          <InlineField
            label="Metric ID"
            labelWidth={LABEL_WIDTH}
            grow
            invalid={hasError('metric_id')}
          >
            <Input
              value={q.metric_id || ''}
              placeholder="metric id"
              spellCheck={false}
              onChange={e => update({ metric_id: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </InlineField>
        </InlineFieldRow>
      )}

      {/* Operations (dynamic_aggregates only) — full-width like Query */}
      {isMode('dynamic_aggregates') && (
        <InlineFieldRow>
          <InlineField
            label="Operations"
            labelWidth={LABEL_WIDTH}
            grow
            invalid={hasError('operations')}
            tooltip="Gnocchi aggregation expression, e.g. (metric metric-id mean)"
          >
            <TextArea
              rows={3}
              spellCheck={false}
              value={q.operations || ''}
              placeholder="(metric metric-id mean)"
              onChange={e => update({ operations: e.currentTarget.value })}
              onBlur={() => onRunQuery()}
            />
          </InlineField>
        </InlineFieldRow>
      )}

      {/* Metric name + aggregator + granularity row */}
      <InlineFieldRow>
        {isMode('resource', 'resource_search', 'resource_aggregation') && (
          <InlineField
            label={isMode('resource_search') ? 'Metric regex' : 'Metric name'}
            labelWidth={LABEL_WIDTH}
            invalid={hasError('metric_name')}
          >
            <Select
              width={20}
              options={metricOptions}
              value={q.metric_name || null}
              allowCustomValue
              onChange={v => run({ metric_name: String(v.value ?? '') })}
            />
          </InlineField>
        )}

        {!isMode('dynamic_aggregates') && (
          <InlineField label="Aggregator" labelWidth={LABEL_WIDTH} invalid={hasError('aggregator')}>
            <Select
              width={16}
              options={aggregatorOptions}
              value={q.aggregator || null}
              onChange={v => run({ aggregator: String(v.value ?? '') })}
            />
          </InlineField>
        )}

        <InlineField label="Granularity" labelWidth={LABEL_WIDTH}>
          <Input
            width={12}
            value={q.granularity || ''}
            placeholder="seconds"
            onChange={e => update({ granularity: e.currentTarget.value })}
            onBlur={() => onRunQuery()}
          />
        </InlineField>
      </InlineFieldRow>

      {/* Reaggregator / overlap / fill / missing-datapoints row */}
      <InlineFieldRow>
        {isMode('resource_aggregation') && (
          <InlineField label="Reaggregator" labelWidth={LABEL_WIDTH}>
            <Select
              width={16}
              options={REAGGREGATORS}
              value={q.reaggregator || 'none'}
              onChange={v => run({ reaggregator: String(v.value ?? 'none') })}
            />
          </InlineField>
        )}

        {isMode('resource_aggregation', 'dynamic_aggregates') && (
          <>
            <InlineField label="% needed overlap" labelWidth={LABEL_WIDTH}>
              <Input
                width={10}
                value={String(q.needed_overlap ?? 0)}
                placeholder="0"
                onChange={e => update({ needed_overlap: Number(e.currentTarget.value) })}
                onBlur={() => onRunQuery()}
              />
            </InlineField>
            <InlineField label="Fill" labelWidth={LABEL_WIDTH}>
              <Input
                width={10}
                value={String(q.fill ?? 0)}
                placeholder="0"
                onChange={e => update({ fill: Number(e.currentTarget.value) })}
                onBlur={() => onRunQuery()}
              />
            </InlineField>
          </>
        )}

        {!isMode('resource_aggregation', 'dynamic_aggregates') && (
          <InlineField label="Missing datapoints as zero" labelWidth={26}>
            <Switch
              value={q.draw_missing_datapoint_as_zero ?? true}
              onChange={e => run({ draw_missing_datapoint_as_zero: e.currentTarget.checked })}
            />
          </InlineField>
        )}
      </InlineFieldRow>

      {/* Label */}
      <InlineFieldRow>
        <InlineField label="Label" labelWidth={LABEL_WIDTH} grow>
          <Input
            value={q.label || ''}
            placeholder="${resource_id} / $metric / $aggregation"
            onChange={e => update({ label: e.currentTarget.value })}
            onBlur={() => onRunQuery()}
          />
        </InlineField>
      </InlineFieldRow>
    </div>
  );
}
