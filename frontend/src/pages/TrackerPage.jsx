import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import { useToast } from '../components/Toast';
import { progressApi, roadmapApi } from '../api';

function TaskItem({ task, onComplete, readOnly = false }) {
  const [completing, setCompleting] = useState(false);
  const done = task.IS_COMPLETED === 1;

  const handleCheck = async () => {
    if (done || completing || readOnly) return;
    setCompleting(true);
    try {
      await onComplete(task.TASK_ID, task.TASK_TITLE);
    } finally {
      setCompleting(false);
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.875rem',
        padding: '1rem 1.25rem',
        background: done ? 'var(--paper-2)' : 'white',
        border: '1px solid var(--paper-3)',
        borderRadius: '12px',
        cursor: done || readOnly ? 'default' : 'pointer',
        transition: 'background 0.2s',
      }}
      onClick={handleCheck}
    >
      {/* Checkbox */}
      <div style={{ paddingTop: '2px', flexShrink: 0 }}>
        {completing ? (
          <div className="spinner spinner-dark" style={{ width: '20px', height: '20px' }} />
        ) : (
          <div className={`custom-checkbox ${done ? 'checked' : ''}`}>
            {done && (
              <svg width="12" height="10" viewBox="0 0 12 10" fill="none">
                <path d="M1 5L4.5 8.5L11 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1 }}>
        <div style={{
          fontWeight: 500,
          fontSize: '0.9rem',
          color: done ? 'var(--ink-4)' : 'var(--ink)',
          textDecoration: done ? 'line-through' : 'none',
          marginBottom: task.TASK_DESCRIPTION ? '0.3rem' : 0,
        }}>
          {task.TASK_TITLE}
        </div>
        {task.TASK_DESCRIPTION && (
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)', lineHeight: 1.5 }}>
            {task.TASK_DESCRIPTION}
          </div>
        )}
        {task.ESTIMATED_HOURS && (
          <div style={{ fontSize: '0.75rem', color: 'var(--ink-4)', marginTop: '0.3rem' }}>
            ~{task.ESTIMATED_HOURS}h estimated
          </div>
        )}
      </div>

      {done && task.COMPLETED_AT && (
        <div style={{ fontSize: '0.72rem', color: 'var(--ink-4)', whiteSpace: 'nowrap', alignSelf: 'center' }}>
          ✓ {new Date(task.COMPLETED_AT).toLocaleDateString()}
        </div>
      )}
    </motion.div>
  );
}

function RoadmapSection({ roadmap, onComplete, onWeekStatsChange, onAdvanceWeek }) {
  const [selectedWeek, setSelectedWeek] = useState(roadmap.CURRENT_WEEK || 1);
  const [tasks,        setTasks]        = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState('');
  const [expanded,     setExpanded]     = useState(true);
  const [advancing,    setAdvancing]    = useState(false);

  useEffect(() => {
    setSelectedWeek(roadmap.CURRENT_WEEK || 1);
  }, [roadmap.ROADMAP_ID, roadmap.CURRENT_WEEK]);

  const fetchWeekTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await progressApi.weeklyTasks(roadmap.ROADMAP_ID, selectedWeek);
      const list = r.data.tasks || [];
      setTasks(list);
      if (selectedWeek === roadmap.CURRENT_WEEK) {
        const doneCount = list.filter(t => t.IS_COMPLETED === 1).length;
        onWeekStatsChange(roadmap.ROADMAP_ID, { done: doneCount, total: list.length });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load tasks for this week.');
    } finally {
      setLoading(false);
    }
  }, [roadmap.ROADMAP_ID, roadmap.CURRENT_WEEK, selectedWeek, onWeekStatsChange]);

  useEffect(() => {
    fetchWeekTasks();
  }, [fetchWeekTasks]);

  const done    = tasks.filter(t => t.IS_COMPLETED === 1).length;
  const total   = tasks.length;
  const allDone = total > 0 && done === total;
  const pct     = total > 0 ? Math.round((done / total) * 100) : 0;
  const isCurrentWeek = selectedWeek === roadmap.CURRENT_WEEK;
  const isFinalWeek   = roadmap.CURRENT_WEEK >= roadmap.TOTAL_WEEKS;

  const handleComplete = async (taskId, taskTitle) => {
    const result = await onComplete(taskId, taskTitle);
    if (result) {
      setTasks(ts => {
        const updated = ts.map(t =>
          t.TASK_ID === taskId ? { ...t, IS_COMPLETED: 1, COMPLETED_AT: t.COMPLETED_AT || new Date().toISOString() } : t
        );
        if (isCurrentWeek) {
          const doneCount = updated.filter(t => t.IS_COMPLETED === 1).length;
          onWeekStatsChange(roadmap.ROADMAP_ID, { done: doneCount, total: updated.length });
        }
        return updated;
      });
    }
  };

  const handleAdvance = async (e) => {
    e.stopPropagation();
    if (advancing) return;
    setAdvancing(true);
    try {
      await onAdvanceWeek(roadmap.ROADMAP_ID, roadmap.INTEREST_NAME);
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div style={{
      background: 'white',
      border: '1px solid var(--paper-3)',
      borderRadius: '16px',
      overflow: 'hidden',
      marginBottom: '1rem',
    }}>
      {/* Section header */}
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        style={{
          width: '100%',
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>{roadmap.INTEREST_NAME}</h3>
            {allDone && (
              <span className="badge badge-green">Week complete ✓</span>
            )}
            {!isCurrentWeek && (
              <span className="badge badge-gray">
                {selectedWeek < roadmap.CURRENT_WEEK ? 'Past week' : 'Upcoming'}
              </span>
            )}
            <span style={{
              fontSize: '0.75rem',
              color: 'var(--ink-3)',
              marginLeft: 'auto',
            }}>
              Week {selectedWeek} of {roadmap.TOTAL_WEEKS}
              {!isCurrentWeek && ` (Current: W${roadmap.CURRENT_WEEK})`}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div className="progress-bar" style={{ flex: 1 }}>
              <div
                className={`progress-bar-fill ${allDone ? 'green' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
              {done}/{total} tasks
            </span>
          </div>
        </div>
        <span style={{ color: 'var(--ink-3)', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
          ▾
        </span>
      </button>

      {/* Tasks + Week Navigation */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            style={{ overflow: 'hidden' }}
          >
            {/* Week navigation bar */}
            <div style={{
              padding: '0 1.25rem 0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={selectedWeek <= 1}
                  onClick={() => setSelectedWeek(w => Math.max(1, w - 1))}
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', opacity: selectedWeek <= 1 ? 0.45 : 1 }}
                >
                  ‹ Prev
                </button>
                <select
                  aria-label={`Select week for ${roadmap.INTEREST_NAME}`}
                  value={selectedWeek}
                  onChange={(e) => setSelectedWeek(Number(e.target.value))}
                  style={{ width: 'auto', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
                >
                  {Array.from({ length: roadmap.TOTAL_WEEKS || 1 }, (_, i) => i + 1).map(wk => (
                    <option key={wk} value={wk}>
                      Week {wk}{wk === roadmap.CURRENT_WEEK ? ' (Current)' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={selectedWeek >= roadmap.TOTAL_WEEKS}
                  onClick={() => setSelectedWeek(w => Math.min(roadmap.TOTAL_WEEKS, w + 1))}
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', opacity: selectedWeek >= roadmap.TOTAL_WEEKS ? 0.45 : 1 }}
                >
                  Next ›
                </button>
              </div>

              {isCurrentWeek && allDone && roadmap.STATUS === 'active' && (
                <button
                  type="button"
                  className="btn btn-success"
                  disabled={advancing}
                  onClick={handleAdvance}
                  style={{ padding: '0.4rem 0.9rem', fontSize: '0.8rem' }}
                >
                  {advancing ? (
                    <><div className="spinner" style={{ width: '13px', height: '13px' }} /> Updating...</>
                  ) : isFinalWeek ? (
                    'Complete roadmap ✓'
                  ) : (
                    `Advance to Week ${roadmap.CURRENT_WEEK + 1} →`
                  )}
                </button>
              )}
            </div>

            <div style={{ padding: '0 1.25rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {loading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '1.5rem' }}>
                  <div className="spinner spinner-dark" />
                </div>
              ) : error ? (
                <div style={{
                  background: 'var(--red-lt)',
                  color: 'var(--red)',
                  padding: '0.85rem 1rem',
                  borderRadius: '10px',
                  fontSize: '0.85rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}>
                  <span>{error}</span>
                  <button type="button" className="btn btn-ghost" onClick={fetchWeekTasks} style={{ padding: '0.25rem 0.7rem', fontSize: '0.78rem' }}>
                    Retry
                  </button>
                </div>
              ) : tasks.length === 0 ? (
                <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', textAlign: 'center', padding: '1rem' }}>
                  No tasks for Week {selectedWeek}.
                </p>
              ) : (
                tasks.map(task => (
                  <TaskItem key={task.TASK_ID} task={task} onComplete={handleComplete} />
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function TrackerPage() {
  const [searchParams] = useSearchParams();
  const [roadmaps,       setRoadmaps]       = useState([]);
  const [weekStats,      setWeekStats]      = useState({});
  const [loading,        setLoading]        = useState(true);
  const [loadError,      setLoadError]      = useState('');
  const [filter,         setFilter]         = useState(searchParams.get('roadmap') || 'all');
  const { celebrate, addToast } = useToast();

  const loadDashboard = useCallback(async () => {
    setLoadError('');
    try {
      const r = await progressApi.dashboard();
      const rms = r.data.dashboard?.roadmaps || [];
      setRoadmaps(rms);
      const initialStats = {};
      rms.forEach(rm => {
        initialStats[rm.ROADMAP_ID] = {
          done: rm.DONE_TASKS || 0,
          total: (rm.PENDING_TASKS || 0) + (rm.DONE_TASKS || 0),
        };
      });
      setWeekStats(initialStats);
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Could not load weekly tracker.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleWeekStatsChange = useCallback((roadmapId, counts) => {
    setWeekStats(prev => ({ ...prev, [roadmapId]: counts }));
  }, []);

  const handleComplete = async (taskId, taskTitle) => {
    try {
      const { data } = await progressApi.completeTask(taskId, { taskTitle });
      if (data.success) {
        if (data.alreadyDone) {
          addToast(data.celebration || 'Task was already completed.', 'default');
          return true;
        }
        if (data.allWeekDone) {
          celebrate(data.celebration || 'You finished all tasks for this week!');
        } else {
          addToast(data.celebration || `"${taskTitle}" marked complete!`, 'success');
        }
        return true;
      }
      return false;
    } catch (err) {
      addToast(err.response?.data?.message || 'Could not complete task. Try again.', 'error');
      return false;
    }
  };

  const handleAdvanceWeek = async (roadmapId, interestName) => {
    try {
      const { data } = await roadmapApi.advanceWeek(roadmapId);
      if (data.status === 'COMPLETED') {
        celebrate(`Congratulations! You completed the entire ${interestName} roadmap!`);
      } else {
        celebrate(`Moved ${interestName} forward to the next week!`);
      }
      await loadDashboard();
    } catch (err) {
      addToast(err.response?.data?.message || 'Could not advance week.', 'error');
    }
  };

  const displayed = filter === 'all'
    ? roadmaps
    : roadmaps.filter(r => String(r.ROADMAP_ID) === filter);

  const totalTasks = roadmaps.reduce((s, r) => s + (weekStats[r.ROADMAP_ID]?.total ?? ((r.PENDING_TASKS || 0) + (r.DONE_TASKS || 0))), 0);
  const doneTasks  = roadmaps.reduce((s, r) => s + (weekStats[r.ROADMAP_ID]?.done ?? (r.DONE_TASKS || 0)), 0);
  const weekPct    = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  return (
    <AppLayout>
      <div className="fade-up">
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>Weekly tracker</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
            Check off tasks as you complete them, browse weeks, and advance when ready.
          </p>
        </div>

        {/* Week summary bar */}
        {roadmaps.length > 0 && (
          <div style={{
            background: 'white',
            border: '1px solid var(--paper-3)',
            borderRadius: '14px',
            padding: '1.25rem 1.5rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1.5rem',
            flexWrap: 'wrap',
          }} className="fade-up fade-up-1">
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Current week across active plans
              </div>
              <div style={{ fontFamily: 'Syne', fontSize: '1.5rem', fontWeight: 800 }}>
                {doneTasks}/{totalTasks}
                <span style={{ fontSize: '0.9rem', color: 'var(--ink-3)', fontFamily: 'DM Sans', fontWeight: 400, marginLeft: '0.3rem' }}>
                  tasks done
                </span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: '160px' }}>
              <div className="progress-bar" style={{ height: '10px' }}>
                <div
                  className={`progress-bar-fill ${weekPct === 100 ? 'green' : ''}`}
                  style={{ width: `${weekPct}%` }}
                />
              </div>
            </div>
            <div style={{
              fontFamily: 'Syne',
              fontSize: '1.5rem',
              fontWeight: 800,
              color: weekPct === 100 ? 'var(--green)' : 'var(--ink)',
            }}>
              {weekPct}%
            </div>
          </div>
        )}

        {/* Filter tabs */}
        {roadmaps.length > 1 && (
          <div style={{ display: 'flex', gap: '8px', marginBottom: '1.5rem', flexWrap: 'wrap' }} className="fade-up fade-up-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              style={{
                padding: '0.4rem 1rem',
                borderRadius: '999px',
                border: `1.5px solid ${filter === 'all' ? 'var(--ink)' : 'var(--paper-3)'}`,
                background: filter === 'all' ? 'var(--ink)' : 'white',
                color: filter === 'all' ? 'white' : 'var(--ink-3)',
                fontSize: '0.825rem',
                cursor: 'pointer',
                fontFamily: 'DM Sans',
                transition: 'all 0.15s',
              }}
            >
              All interests
            </button>
            {roadmaps.map(r => (
              <button
                type="button"
                key={r.ROADMAP_ID}
                onClick={() => setFilter(String(r.ROADMAP_ID))}
                style={{
                  padding: '0.4rem 1rem',
                  borderRadius: '999px',
                  border: `1.5px solid ${filter === String(r.ROADMAP_ID) ? 'var(--ink)' : 'var(--paper-3)'}`,
                  background: filter === String(r.ROADMAP_ID) ? 'var(--ink)' : 'white',
                  color: filter === String(r.ROADMAP_ID) ? 'white' : 'var(--ink-3)',
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  fontFamily: 'DM Sans',
                  transition: 'all 0.15s',
                }}
              >
                {r.INTEREST_NAME}
              </button>
            ))}
          </div>
        )}

        {/* Roadmap task sections */}
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '3rem' }}>
            <div className="spinner spinner-dark" style={{ width: '32px', height: '32px' }} />
          </div>
        ) : loadError ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <p style={{ color: 'var(--red)', marginBottom: '1rem' }}>{loadError}</p>
            <button type="button" className="btn btn-primary" onClick={loadDashboard}>Retry</button>
          </div>
        ) : roadmaps.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '3rem',
            border: '1.5px dashed var(--paper-3)',
            borderRadius: '16px',
          }}>
            <p style={{ color: 'var(--ink-3)', marginBottom: '1rem' }}>
              No active roadmaps to track.
            </p>
            <Link to="/onboarding" className="btn btn-primary">Add an interest →</Link>
          </div>
        ) : (
          <div className="fade-up fade-up-3">
            {displayed.map(r => (
              <RoadmapSection
                key={r.ROADMAP_ID}
                roadmap={r}
                onComplete={handleComplete}
                onWeekStatsChange={handleWeekStatsChange}
                onAdvanceWeek={handleAdvanceWeek}
              />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
