/**
 * ProgressStatusSection.jsx
 * Experimental learner progress classification (Decision Tree).
 * Fetches GET /api/ml/progress-status via the authenticated api client.
 */

import { useState, useCallback, useEffect } from 'react';
import { mlApi } from '../api';
import { useToast } from './Toast';

const CATEGORY_STYLE = {
  'On Track':        { color: '#2d6a4f', bg: '#d8f3dc', border: '#2d6a4f' },
  'At Risk':         { color: '#b45309', bg: '#fef3c7', border: '#b45309' },
  'Needs Attention': { color: '#b91c1c', bg: '#fee2e2', border: '#b91c1c' },
};

const FRIENDLY_FEATURE = {
  task_completion_pct:    { label: 'Task completion',       suffix: '%', decimals: 0 },
  weekly_completion_rate: { label: 'Weekly completion rate', suffix: '%', decimals: 0 },
  overdue_tasks:          { label: 'Overdue tasks',         suffix: '',  decimals: 0 },
  streak_count:           { label: 'Learning streak',       suffix: ' days', decimals: 0 },
  milestone_completion_pct: { label: 'Milestone completion', suffix: '%', decimals: 0 },
  progress_vs_planned:    { label: 'Progress vs planned',   suffix: 'x',  decimals: 2 },
};

const conditionToText = (cond) => {
  const c = String(cond);
  const lower = c.toLowerCase();

  const featMap = {
    'task_completion_pct': 'task completion',
    'weekly_completion_rate': 'weekly completion rate',
    'overdue_tasks': 'overdue tasks',
    'streak_count': 'learning streak',
    'milestone_completion_pct': 'milestone completion',
    'progress_vs_planned': 'progress vs planned',
  };

  let featKey = Object.keys(featMap).find((k) => c.includes(k));
  let featName = featKey ? featMap[featKey] : 'a progress factor';
  let op = c.includes('>') ? 'is above' : 'is below';
  let numMatch = c.match(/([\d.]+)\s*$/);
  let num = numMatch ? numMatch[1] : '';

  if (lower.includes('go left')) op = 'is below';
  if (lower.includes('go right')) op = 'is above';

  return `${featName} ${op} ${num}`;
};

const explainInPlainWords = (explanation, category) => {
  const conditions = Array.isArray(explanation?.path_conditions) ? explanation.path_conditions : [];
  if (conditions.length === 0) {
    return `The model classified your progress as "${category}" based on your overall activity pattern.`;
  }

  const parts = conditions.map((c) => conditionToText(c));
  const intro = `The decision tree looked at: ${parts.slice(0, 2).join(', and ')}.`;
  const closing = `This combination led to the "${category}" classification.`;

  return `${intro} ${closing}`;
};

function ProbabilityBar({ category, pct }) {
  const style = CATEGORY_STYLE[category] || CATEGORY_STYLE['On Track'];
  return (
    <div style={{ marginBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '3px' }}>
        <span style={{ color: 'var(--ink-2)', fontWeight: 600 }}>{category}</span>
        <span style={{ color: 'var(--ink-4)' }}>{Math.round(pct * 100)}%</span>
      </div>
      <div className="progress-bar" style={{ height: '8px' }}>
        <div
          className="progress-bar-fill"
          style={{ width: `${Math.round(pct * 100)}%`, background: style.color }}
        />
      </div>
    </div>
  );
}

function FeatureGrid({ features }) {
  if (!features) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px' }}>
      {Object.entries(features).map(([key, value]) => {
        const meta = FRIENDLY_FEATURE[key] || { label: key, suffix: '', decimals: 0 };
        const num = typeof value === 'number' ? value : Number(value);
        const display = value === null || value === undefined || !Number.isFinite(num)
          ? '—'
          : num.toFixed(meta.decimals) + meta.suffix;
        return (
          <div key={key} style={{
            background: 'white',
            border: '1px solid var(--paper-3)',
            borderRadius: '10px',
            padding: '0.9rem 1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {meta.label}
            </div>
            <div style={{ fontFamily: 'Syne', fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)' }}>
              {display}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function ProgressStatusSection({ onRetry }) {
  const { addToast } = useToast();
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const fetchStatus = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const res = await mlApi.progressStatus();
      setData(res.data);
      setStatus('success');
    } catch (err) {
      const msg = err.response?.data?.message || 'Could not load progress classification.';
      setError(msg);
      setStatus('error');
      addToast(msg, 'error');
    }
  }, [addToast]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleRetry = () => {
    fetchStatus();
    if (onRetry) onRetry();
  };

  const insufficientData = data && data.insufficientData;
  const cat = data?.prediction?.category;
  const style = CATEGORY_STYLE[cat] || CATEGORY_STYLE['On Track'];

  if (status === 'loading') {
    return (
      <div style={{
        background: 'white', border: '1px solid var(--paper-3)',
        borderRadius: '14px', padding: '1.5rem',
        display: 'flex', flexDirection: 'column', gap: '1rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div className="spinner spinner-dark" style={{ width: '24px', height: '24px' }} />
          <span style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>Analyzing your progress…</span>
        </div>
        <div style={{ height: '80px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-3)', fontSize: '0.85rem' }}>
          Fetching classification from ML service
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div style={{
        background: 'var(--red-lt)', border: '1px solid var(--red)',
        borderRadius: '14px', padding: '1.5rem',
        display: 'flex', flexDirection: 'column', gap: '1rem',
      }}>
        <div style={{ color: 'var(--red)', fontWeight: 600, fontSize: '0.9rem' }}>
          Progress classification unavailable
        </div>
        <p style={{ color: 'var(--ink-3)', fontSize: '0.85rem', margin: 0 }}>{error}</p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={handleRetry}
          style={{ fontSize: '0.8rem', padding: '0.35rem 0.9rem', borderColor: 'var(--red)', color: 'var(--red)' }}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  // Insufficient data: no active roadmaps, no classification available
  if (insufficientData && !cat) {
    return (
      <div style={{
        background: 'var(--paper-2)',
        borderRadius: '14px',
        padding: '1.5rem',
        marginTop: '2rem',
        display: 'flex', flexDirection: 'column', gap: '1rem',
      }}>
        <div style={{ color: 'var(--ink-3)', fontSize: '0.9rem', fontWeight: 600 }}>
          Insufficient data for classification
        </div>
        <p style={{ color: 'var(--ink-3)', fontSize: '0.85rem', margin: 0, lineHeight: 1.5 }}>
          {data.message || 'No active roadmaps found. Add an interest to get a progress classification.'}
        </p>
        <div style={{
          display: 'flex', flexDirection: 'column', gap: '6px',
          fontSize: '0.8rem', color: 'var(--ink-4)',
        }}>
          {Object.entries(data.features || {}).map(([key, value]) => (
            <div key={key} style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.05em' }}>{key}</span>
              <span style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{value === null ? '—' : value}</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={handleRetry}
          style={{ alignSelf: 'flex-start', fontSize: '0.8rem', padding: '0.35rem 0.9rem' }}
        >
          Refresh classification
        </button>
      </div>
    );
  }

  const probabilities = data.prediction?.probabilities || {};
  const features = data.features || {};
  const explanation = explainInPlainWords(data.explanation, cat);

  return (
    <div style={{
      background: 'white',
      border: '1px solid var(--paper-3)',
      borderRadius: '14px',
      padding: '1.5rem',
      marginTop: '2rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '1.25rem',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.3rem' }}>
            ML progress classification
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span
              className="badge"
              style={{
                background: style.bg,
                color: style.color,
                border: `1px solid ${style.border}`,
                fontSize: '0.85rem',
                fontWeight: 700,
                padding: '0.45rem 1rem',
              }}
            >
              {cat}
            </span>
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-3)', marginTop: '0.4rem', lineHeight: 1.5 }}>
            {explanation}
          </p>
        </div>
        <div style={{
          fontSize: '0.78rem',
          color: 'var(--ink-4)',
          fontStyle: 'italic',
          maxWidth: '260px',
          lineHeight: 1.5,
        }}>
          Experimental model — based on your current task, streak, and milestone data.
          Not a guarantee of future performance.
        </div>
      </div>

      {/* Probabilities */}
      <div>
        <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.6rem' }}>
          Classification confidence
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {[
            ['On Track', probabilities['On Track'] ?? 0],
            ['At Risk', probabilities['At Risk'] ?? 0],
            ['Needs Attention', probabilities['Needs Attention'] ?? 0],
          ].map(([category, pct]) => (
            <ProbabilityBar key={category} category={category} pct={pct} />
          ))}
        </div>
      </div>

      {/* Features */}
      <div>
        <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.6rem' }}>
          Features used
        </div>
        <FeatureGrid features={features} />
      </div>

      {insufficientData && cat && (
        <div style={{
          background: 'var(--paper-2)',
          borderRadius: '10px',
          padding: '0.9rem 1rem',
          fontSize: '0.85rem',
          color: 'var(--ink-3)',
        }}>
          Planned progress data is unavailable for some roadmaps. Classification is based on available features only.
        </div>
      )}

      <button
        type="button"
        className="btn btn-ghost"
        onClick={handleRetry}
        style={{ alignSelf: 'flex-start', fontSize: '0.8rem', padding: '0.35rem 0.9rem' }}
      >
        Refresh classification
      </button>
    </div>
  );
}
