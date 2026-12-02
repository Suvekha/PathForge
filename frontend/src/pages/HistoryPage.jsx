import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import { roadmapApi, progressApi } from '../api';

const STATUS_BADGES = {
  active:      { bg: 'var(--green-lt)',  color: 'var(--green)',  label: 'Active' },
  completed:   { bg: 'var(--blue-lt)',   color: 'var(--blue)',   label: 'Completed' },
  paused:      { bg: 'var(--amber-lt)',  color: 'var(--amber)',  label: 'Paused' },
  deactivated: { bg: 'var(--paper-2)',   color: 'var(--ink-3)',  label: 'Deactivated' },
};

const ACTION_LABELS = {
  TASK_COMPLETE:        { label: 'Task done',      cls: 'badge-green' },
  WEEK_COMPLETED:       { label: 'Week complete',  cls: 'badge-green' },
  WEEK_ADVANCED:        { label: 'Week advanced',  cls: 'badge-blue' },
  MILESTONE_ACHIEVED:   { label: 'Milestone',      cls: 'badge-blue' },
  ROADMAP_CREATED:      { label: 'Created',        cls: 'badge-purple' },
  ROADMAP_REGENERATED:  { label: 'Regenerated',    cls: 'badge-amber' },
  ROADMAP_COMPLETED:    { label: 'Completed',      cls: 'badge-green' },
  INTEREST_ADDED:       { label: 'Interest added', cls: 'badge-purple' },
  INTEREST_DEACTIVATED: { label: 'Deactivated',    cls: 'badge-gray' },
  USER_REGISTERED:      { label: 'Registered',     cls: 'badge-gray' },
};

function HistoricalInspector({ roadmap }) {
  const [week,       setWeek]       = useState(roadmap.CURRENT_WEEK || 1);
  const [tasks,      setTasks]      = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState('');

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, mRes] = await Promise.all([
        progressApi.weeklyTasks(roadmap.ROADMAP_ID, week),
        progressApi.milestones(roadmap.ROADMAP_ID),
      ]);
      setTasks(tRes.data.tasks || []);
      setMilestones(mRes.data.milestones || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load roadmap details.');
    } finally {
      setLoading(false);
    }
  }, [roadmap.ROADMAP_ID, week]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      style={{
        overflow: 'hidden',
        borderTop: '1px solid var(--paper-2)',
        marginTop: '1rem',
        paddingTop: '1rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.875rem' }}>
        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-2)' }}>
          Historical inspection — Roadmap #{roadmap.ROADMAP_ID}
        </span>
        <select
          aria-label={`Select week for historical roadmap ${roadmap.ROADMAP_ID}`}
          value={week}
          onChange={(e) => setWeek(Number(e.target.value))}
          style={{ width: 'auto', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
        >
          {Array.from({ length: roadmap.TOTAL_WEEKS || 1 }, (_, i) => i + 1).map((w) => (
            <option key={w} value={w}>Week {w}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem' }}>
          <div className="spinner spinner-dark" />
        </div>
      ) : error ? (
        <p style={{ color: 'var(--red)', fontSize: '0.825rem' }}>{error}</p>
      ) : (
        <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
              Week {week} tasks ({tasks.filter(t => t.IS_COMPLETED === 1).length}/{tasks.length})
            </div>
            {tasks.length === 0 ? (
              <p style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>No tasks recorded for this week.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {tasks.map((t) => (
                  <div key={t.TASK_ID} style={{
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    background: t.IS_COMPLETED === 1 ? 'var(--green-lt)' : 'var(--paper-2)',
                    fontSize: '0.8rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}>
                    <span style={{ color: t.IS_COMPLETED === 1 ? 'var(--green)' : 'var(--ink-2)' }}>
                      {t.IS_COMPLETED === 1 ? '✓ ' : '○ '}{t.TASK_TITLE}
                    </span>
                    {t.ESTIMATED_HOURS && (
                      <span style={{ color: 'var(--ink-4)', whiteSpace: 'nowrap' }}>{t.ESTIMATED_HOURS}h</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
              Milestones ({milestones.filter(m => m.IS_ACHIEVED === 1).length}/{milestones.length})
            </div>
            {milestones.length === 0 ? (
              <p style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>No milestones recorded.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {milestones.map((m) => (
                  <div key={m.MILESTONE_ID} style={{
                    padding: '0.55rem 0.75rem',
                    borderRadius: '8px',
                    background: m.IS_ACHIEVED === 1 ? 'var(--green-lt)' : 'var(--paper-2)',
                    fontSize: '0.8rem',
                    color: m.IS_ACHIEVED === 1 ? 'var(--green)' : 'var(--ink-2)',
                  }}>
                    {m.IS_ACHIEVED === 1 ? '✓ ' : '◎ '}M{m.MONTH_NUMBER}: {m.MILESTONE_TITLE}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}

export default function HistoryPage() {
  const [tab,           setTab]           = useState('roadmaps'); // 'roadmaps' | 'audit' | 'analytics'
  const [history,       setHistory]       = useState([]);
  const [statusFilter,  setStatusFilter]  = useState('all');
  const [expandedId,    setExpandedId]    = useState(null);
  const [logs,          setLogs]          = useState([]);
  const [actionFilter,  setActionFilter]  = useState('');
  const [roadmapFilter, setRoadmapFilter] = useState('');
  const [analytics,     setAnalytics]     = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [hRes, aRes, logRes] = await Promise.all([
        roadmapApi.getHistory(),
        progressApi.analytics(),
        progressApi.history({
          actionType: actionFilter || undefined,
          roadmapId:  roadmapFilter || undefined,
          limit:      100,
        }),
      ]);
      setHistory(hRes.data.history || []);
      setAnalytics(aRes.data.analytics || null);
      setLogs(logRes.data.logs || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load history and analytics.');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, roadmapFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredHistory = statusFilter === 'all'
    ? history
    : history.filter((r) => (r.EFFECTIVE_STATUS || r.STATUS) === statusFilter);

  const summary = analytics?.summary || {};
  const weeklyTrend = analytics?.weeklyTrend || [];
  const maxTrendTasks = Math.max(1, ...weeklyTrend.map((w) => w.TASKS_COMPLETED || 0));

  return (
    <AppLayout>
      <div className="fade-up">
        <div style={{ marginBottom: '1.75rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>History &amp; analytics</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
            Review past and active roadmaps, full audit logs, and progress trends.
          </p>
        </div>

        {/* Top tab bar */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '1.75rem', flexWrap: 'wrap' }}>
          {[
            ['roadmaps',  'Roadmap history'],
            ['audit',     'Audit & activity'],
            ['analytics', 'Progress analytics'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              style={{
                padding: '0.5rem 1.1rem',
                borderRadius: '999px',
                border: `1.5px solid ${tab === key ? 'var(--ink)' : 'var(--paper-3)'}`,
                background: tab === key ? 'var(--ink)' : 'white',
                color: tab === key ? 'white' : 'var(--ink-3)',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: 'pointer',
                fontFamily: 'DM Sans',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '3rem' }}>
            <div className="spinner spinner-dark" style={{ width: '32px', height: '32px' }} />
          </div>
        ) : error ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <p style={{ color: 'var(--red)', marginBottom: '1rem' }}>{error}</p>
            <button type="button" className="btn btn-primary" onClick={loadAll}>Retry</button>
          </div>
        ) : (
          <>
            {/* ── TAB 1: ROADMAP HISTORY ── */}
            {tab === 'roadmaps' && (
              <div>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                  {['all', 'active', 'completed', 'paused', 'deactivated'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      style={{
                        padding: '0.35rem 0.85rem',
                        borderRadius: '999px',
                        border: `1px solid ${statusFilter === st ? 'var(--ink)' : 'var(--paper-3)'}`,
                        background: statusFilter === st ? 'var(--ink)' : 'white',
                        color: statusFilter === st ? 'white' : 'var(--ink-3)',
                        fontSize: '0.78rem',
                        textTransform: 'capitalize',
                        cursor: 'pointer',
                      }}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--ink-3)' }}>
                    No roadmaps match this filter.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {filteredHistory.map((rm) => {
                      const eff = (rm.EFFECTIVE_STATUS || rm.STATUS || 'active').toLowerCase();
                      const badge = STATUS_BADGES[eff] || STATUS_BADGES.active;
                      const pct = Math.min(Math.round(rm.PROGRESS_PCT || 0), 100);
                      const isExpanded = expandedId === rm.ROADMAP_ID;

                      return (
                        <div key={rm.ROADMAP_ID} className="card" style={{ padding: '1.25rem 1.5rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
                            <div style={{ flex: 1, minWidth: '220px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                                <h3 style={{ fontSize: '1.05rem' }}>{rm.INTEREST_NAME}</h3>
                                <span className="badge badge-gray" style={{ textTransform: 'capitalize' }}>
                                  {rm.SKILL_LEVEL}
                                </span>
                                <span className="badge" style={{ background: badge.bg, color: badge.color }}>
                                  {badge.label}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)' }}>
                                Created {new Date(rm.CREATED_AT).toLocaleDateString()} · Week {rm.CURRENT_WEEK} of {rm.TOTAL_WEEKS} ({rm.TOTAL_WEEKS}w plan)
                              </div>
                            </div>

                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => setExpandedId(isExpanded ? null : rm.ROADMAP_ID)}
                              style={{ fontSize: '0.8rem', padding: '0.35rem 0.85rem' }}
                            >
                              {isExpanded ? 'Hide details ▴' : 'Inspect ▾'}
                            </button>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: '0.3rem' }}>
                                <span>Tasks ({rm.DONE_TASKS || 0}/{rm.TOTAL_TASKS || 0})</span>
                                <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{pct}%</span>
                              </div>
                              <div className="progress-bar">
                                <div className={`progress-bar-fill ${pct === 100 ? 'green' : ''}`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: '0.3rem' }}>
                                <span>Milestones ({rm.ACHIEVED_MILESTONES || 0}/{rm.TOTAL_MILESTONES || 0})</span>
                                <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{Math.round(rm.MILESTONE_PCT || 0)}%</span>
                              </div>
                              <div className="progress-bar">
                                <div className="progress-bar-fill green" style={{ width: `${Math.min(100, Math.round(rm.MILESTONE_PCT || 0))}%` }} />
                              </div>
                            </div>
                          </div>

                          <AnimatePresence>
                            {isExpanded && <HistoricalInspector roadmap={rm} />}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 2: AUDIT & ACTIVITY LOG ── */}
            {tab === 'audit' && (
              <div>
                <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                  <select
                    aria-label="Filter by event type"
                    value={actionFilter}
                    onChange={(e) => setActionFilter(e.target.value)}
                    style={{ width: 'auto', minWidth: '180px', padding: '0.45rem 0.75rem', fontSize: '0.85rem' }}
                  >
                    <option value="">All event types</option>
                    {Object.entries(ACTION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v.label} ({k})</option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by roadmap"
                    value={roadmapFilter}
                    onChange={(e) => setRoadmapFilter(e.target.value)}
                    style={{ width: 'auto', minWidth: '180px', padding: '0.45rem 0.75rem', fontSize: '0.85rem' }}
                  >
                    <option value="">All roadmaps</option>
                    {history.map((r) => (
                      <option key={r.ROADMAP_ID} value={r.ROADMAP_ID}>
                        #{r.ROADMAP_ID} — {r.INTEREST_NAME} ({r.EFFECTIVE_STATUS || r.STATUS})
                      </option>
                    ))}
                  </select>
                </div>

                {logs.length === 0 ? (
                  <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--ink-3)' }}>
                    No audit events found for the selected filters.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {logs.map((log) => {
                      const meta = ACTION_LABELS[log.ACTION_TYPE] || { label: log.ACTION_TYPE, cls: 'badge-gray' };
                      return (
                        <div key={log.LOG_ID} style={{
                          background: 'white',
                          border: '1px solid var(--paper-3)',
                          borderRadius: '12px',
                          padding: '0.85rem 1.1rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          flexWrap: 'wrap',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, minWidth: '220px', flexWrap: 'wrap' }}>
                            <span className={`badge ${meta.cls}`}>{meta.label}</span>
                            {log.INTEREST_NAME && (
                              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--ink-3)' }}>
                                [{log.INTEREST_NAME}]
                              </span>
                            )}
                            <span style={{ fontSize: '0.85rem', color: 'var(--ink-2)' }}>{log.LOG_MESSAGE}</span>
                            {(log.OLD_VALUE || log.NEW_VALUE) && (
                              <span className="badge badge-gray">
                                {log.OLD_VALUE || '—'} → {log.NEW_VALUE || '—'}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.76rem', color: 'var(--ink-4)', whiteSpace: 'nowrap' }}>
                            {new Date(log.LOGGED_AT).toLocaleString()}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB 3: PROGRESS ANALYTICS ── */}
            {tab === 'analytics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {/* Summary KPI cards */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '12px',
                }}>
                  {[
                    ['Overall tasks',     `${Math.round(summary.OVERALL_TASK_PCT || 0)}%`, `${summary.DONE_TASKS || 0}/${summary.TOTAL_TASKS || 0} completed`],
                    ['Milestones',        `${Math.round(summary.MILESTONE_PCT || 0)}%`,    `${summary.ACHIEVED_MILESTONES || 0}/${summary.TOTAL_MILESTONES || 0} achieved`],
                    ['Hours invested',    `${Number(summary.HOURS_DONE || 0).toFixed(1)}h`, `of ${Number(summary.HOURS_TOTAL || 0).toFixed(1)}h planned`],
                    ['Active streak',     `${analytics?.streak || 0}d`,                    `${analytics?.totalDone || 0} total completions`],
                    ['Overdue tasks',     summary.OVERDUE_TASKS || 0,                      'across active roadmaps'],
                  ].map(([label, val, sub]) => (
                    <div key={label} className="card" style={{ padding: '1.1rem 1.25rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
                        {label}
                      </div>
                      <div style={{ fontFamily: 'Syne', fontSize: '1.75rem', fontWeight: 800 }}>{val}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', marginTop: '0.2rem' }}>{sub}</div>
                    </div>
                  ))}
                </div>

                {/* Weekly completion trend */}
                <div className="card">
                  <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>Weekly completion trend</h2>
                  {weeklyTrend.length === 0 ? (
                    <p style={{ fontSize: '0.85rem', color: 'var(--ink-3)' }}>
                      Complete tasks to see your weekly completion trend.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {weeklyTrend.map((w) => {
                        const widthPct = Math.round(((w.TASKS_COMPLETED || 0) / maxTrendTasks) * 100);
                        return (
                          <div key={w.WEEK_START} style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)', width: '96px', flexShrink: 0 }}>
                              {w.WEEK_START}
                            </span>
                            <div className="progress-bar" style={{ flex: 1, height: '10px' }}>
                              <div className="progress-bar-fill green" style={{ width: `${widthPct}%` }} />
                            </div>
                            <span style={{ fontSize: '0.8rem', fontWeight: 600, minWidth: '110px', textAlign: 'right' }}>
                              {w.TASKS_COMPLETED} tasks · {Number(w.HOURS_COMPLETED || 0).toFixed(1)}h
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Roadmap-wise progress comparison */}
                <div className="card">
                  <h2 style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>Roadmap-wise progress comparison</h2>
                  {(!analytics?.roadmapComparison || analytics.roadmapComparison.length === 0) ? (
                    <p style={{ fontSize: '0.85rem', color: 'var(--ink-3)' }}>No roadmaps to compare yet.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {analytics.roadmapComparison.map((r) => {
                        const eff = (r.EFFECTIVE_STATUS || r.STATUS || 'active').toLowerCase();
                        const badge = STATUS_BADGES[eff] || STATUS_BADGES.active;
                        return (
                          <div key={r.ROADMAP_ID} style={{
                            padding: '0.85rem 1rem',
                            border: '1px solid var(--paper-2)',
                            borderRadius: '12px',
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <strong style={{ fontSize: '0.9rem' }}>{r.INTEREST_NAME}</strong>
                                <span className="badge" style={{ background: badge.bg, color: badge.color }}>{badge.label}</span>
                              </div>
                              <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                                {Number(r.HOURS_DONE || 0).toFixed(1)}/{Number(r.HOURS_TOTAL || 0).toFixed(1)}h · W{r.CURRENT_WEEK}/{r.TOTAL_WEEKS}
                              </span>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                              <div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginBottom: '0.2rem' }}>
                                  Tasks: {r.DONE_TASKS}/{r.TOTAL_TASKS} ({Math.round(r.TASK_PCT || 0)}%)
                                </div>
                                <div className="progress-bar">
                                  <div className="progress-bar-fill" style={{ width: `${Math.min(100, Math.round(r.TASK_PCT || 0))}%` }} />
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginBottom: '0.2rem' }}>
                                  Milestones: {r.ACHIEVED_MILESTONES}/{r.TOTAL_MILESTONES} ({Math.round(r.MILESTONE_PCT || 0)}%)
                                </div>
                                <div className="progress-bar">
                                  <div className="progress-bar-fill green" style={{ width: `${Math.min(100, Math.round(r.MILESTONE_PCT || 0))}%` }} />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Overdue tasks from RPT_OVERDUE_TASKS */}
                {analytics?.overdueTasks?.length > 0 && (
                  <div className="card">
                    <h2 style={{ fontSize: '1.05rem', marginBottom: '0.85rem', color: 'var(--red)' }}>
                      Overdue tasks ({analytics.overdueTasks.length})
                    </h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {analytics.overdueTasks.map((t) => (
                        <div key={t.TASK_ID} style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.65rem 0.9rem',
                          background: 'var(--red-lt)',
                          borderRadius: '10px',
                          fontSize: '0.825rem',
                        }}>
                          <div>
                            <strong style={{ color: 'var(--ink)' }}>{t.TASK_TITLE}</strong>
                            <span style={{ color: 'var(--ink-3)', marginLeft: '0.5rem' }}>({t.INTEREST_NAME})</span>
                          </div>
                          <span style={{ color: 'var(--red)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {Math.round(t.DAYS_OVERDUE || 0)}d overdue
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

