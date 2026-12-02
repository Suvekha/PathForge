import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import InterestActionModal from '../components/InterestActionModal';
import ProgressStatusSection from '../components/ProgressStatusSection';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { progressApi } from '../api';

const LEVEL_BADGE = {
  beginner:     'badge-blue',
  intermediate: 'badge-amber',
  advanced:     'badge-purple',
};

const STATUS_COLORS = {
  active:    { bg: '#d8f3dc', color: '#2d6a4f' },
  completed: { bg: '#dbeafe', color: '#1d4ed8' },
  paused:    { bg: '#f3f4f6', color: '#6b7280' },
};

function StatCard({ label, value, sub }) {
  return (
    <div style={{
      background: 'white',
      border: '1px solid var(--paper-3)',
      borderRadius: '14px',
      padding: '1.25rem 1.5rem',
    }}>
      <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
        {label}
      </div>
      <div style={{ fontFamily: 'Syne', fontSize: '2rem', fontWeight: 800, lineHeight: 1 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: '0.3rem' }}>{sub}</div>}
    </div>
  );
}

function RoadmapCard({ roadmap, index, onAction }) {
  const navigate = useNavigate();
  const pct = Math.min(Math.round(roadmap.PROGRESS_PCT || 0), 100);
  const statusStyle = STATUS_COLORS[roadmap.STATUS?.toLowerCase()] || STATUS_COLORS.active;
  const levelClass = LEVEL_BADGE[roadmap.SKILL_LEVEL?.toLowerCase()] || 'badge-gray';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07 }}
      onClick={() => navigate(`/tracker?roadmap=${roadmap.ROADMAP_ID}`)}
      style={{
        background: 'white',
        border: '1px solid var(--paper-3)',
        borderRadius: '16px',
        padding: '1.5rem',
        cursor: 'pointer',
        transition: 'all 0.2s',
        position: 'relative',
        overflow: 'hidden',
      }}
      whileHover={{ y: -3, boxShadow: '0 8px 24px rgba(0,0,0,0.08)' }}
    >
      {/* Top accent bar */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        height: '3px',
        background: pct === 100 ? 'var(--green)' : 'var(--ink)',
        borderRadius: '16px 16px 0 0',
      }} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', gap: '0.75rem' }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
            <h3 style={{ fontSize: '1.05rem' }}>
              {roadmap.INTEREST_NAME}
            </h3>
            {roadmap.SKILL_LEVEL && (
              <span className={`badge ${levelClass}`} style={{ textTransform: 'capitalize' }}>
                {roadmap.SKILL_LEVEL}
              </span>
            )}
          </div>
          <p style={{ fontSize: '0.82rem', color: 'var(--ink-3)', lineHeight: 1.5 }}>
            {roadmap.AI_SUMMARY || 'Your personalized learning journey'}
          </p>
        </div>
        <span
          className="badge"
          style={{ background: statusStyle.bg, color: statusStyle.color, flexShrink: 0 }}
        >
          {roadmap.STATUS}
        </span>
      </div>

      {/* Progress bar */}
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: '0.4rem' }}>
          <span>Week {roadmap.CURRENT_WEEK} of {roadmap.TOTAL_WEEKS}</span>
          <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{pct}%</span>
        </div>
        <div className="progress-bar">
          <div
            className={`progress-bar-fill ${pct === 100 ? 'green' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Task stats & actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{
            background: 'var(--paper-2)',
            borderRadius: '8px',
            padding: '0.5rem 0.75rem',
            fontSize: '0.8rem',
          }}>
            <span style={{ fontWeight: 600, color: 'var(--red)' }}>{roadmap.PENDING_TASKS || 0}</span>
            <span style={{ color: 'var(--ink-3)' }}> pending this week</span>
          </div>
          <div style={{
            background: 'var(--green-lt)',
            borderRadius: '8px',
            padding: '0.5rem 0.75rem',
            fontSize: '0.8rem',
          }}>
            <span style={{ fontWeight: 600, color: 'var(--green)' }}>{roadmap.DONE_TASKS || 0}</span>
            <span style={{ color: 'var(--green)' }}> done</span>
          </div>
        </div>

        {roadmap.INTEREST_ID && (
          <div style={{ display: 'flex', gap: '0.5rem' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAction(roadmap, 'regenerate')}
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              Regenerate
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAction(roadmap, 'deactivate')}
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', color: 'var(--red)' }}
            >
              Deactivate
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { addToast, celebrate } = useToast();
  const [data,               setData]               = useState(null);
  const [analytics,          setAnalytics]          = useState(null);
  const [message,            setMessage]            = useState('');
  const [loading,            setLoading]            = useState(true);
  const [loadError,          setLoadError]          = useState('');
  const [weeklyMessageError, setWeeklyMessageError] = useState('');
  const [analyticsError,     setAnalyticsError]     = useState('');
  const [modalTarget, setModalTarget] = useState(null);
  const [modalMode,   setModalMode]   = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoadError('');
    try {
      const { data: d } = await progressApi.dashboard();
      setData(d.dashboard);

      // Load weekly message & analytics separately (non-blocking)
      progressApi.weeklyMessage()
        .then(r => { setMessage(r.data.message); setWeeklyMessageError(''); })
        .catch(() => {
          setWeeklyMessageError('Could not load weekly message.');
        });
      progressApi.analytics()
        .then(r => { setAnalytics(r.data.analytics); setAnalyticsError(''); })
        .catch(() => {
          setAnalyticsError('Could not load analytics.');
        });
    } catch (err) {
      console.error(err);
      setLoadError(err.response?.data?.message || 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  const retryWeeklyMessage = useCallback(async () => {
    setWeeklyMessageError('');
    try {
      const r = await progressApi.weeklyMessage();
      setMessage(r.data.message);
    } catch {
      setWeeklyMessageError('Could not load weekly message. Try again.');
    }
  }, []);

  const retryAnalytics = useCallback(async () => {
    setAnalyticsError('');
    try {
      const r = await progressApi.analytics();
      setAnalytics(r.data.analytics);
    } catch {
      setAnalyticsError('Could not load analytics. Try again.');
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleActionCompleted = async ({ mode, interestName }) => {
    await loadDashboard();
    if (mode === 'regenerate') {
      celebrate(`Regenerated your ${interestName} roadmap with a fresh schedule!`);
    } else {
      addToast(`"${interestName}" has been deactivated. Your history is preserved.`, 'success');
    }
  };

  const hour     = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  if (loading) {
    return (
      <AppLayout>
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '4rem' }}>
          <div className="spinner spinner-dark" style={{ width: '32px', height: '32px' }} />
        </div>
      </AppLayout>
    );
  }

  const roadmaps   = data?.roadmaps   || [];
  const streak     = data?.streak     || 0;
  const totalDone  = data?.totalDone  || 0;
  const totalPending = roadmaps.reduce((s, r) => s + (r.PENDING_TASKS || 0), 0);
  const summary = analytics?.summary;

  if (loadError) {
    return (
      <AppLayout>
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <p style={{ color: 'var(--red)', marginBottom: '1rem' }}>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={loadDashboard}>Retry</button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="fade-up">

        {/* Greeting */}
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>
            {greeting}, {user?.fullName?.split(' ')[0]} 👋
          </h1>
          {message ? (
            <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem', lineHeight: 1.6, maxWidth: '520px' }}>
              {message}
            </p>
          ) : (
            <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
              Here's your learning overview for this week.
            </p>
          )}
          {weeklyMessageError && (
            <div style={{ color: 'var(--red)', fontSize: '0.875rem', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {weeklyMessageError}
              <button type="button" className="btn btn-ghost" onClick={retryWeeklyMessage} style={{ fontSize: '0.78rem', padding: '0.2rem 0.6rem' }}>Retry</button>
            </div>
          )}
        </div>

        {/* Stat cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: '12px',
          marginBottom: '2rem',
        }} className="fade-up fade-up-1">
          <StatCard
            label="Active roadmaps"
            value={roadmaps.length}
            sub="interests in progress"
          />
          <StatCard
            label="Day streak"
            value={streak}
            sub={streak > 0 ? 'Keep it up!' : 'Complete a task today!'}
          />
          <StatCard
            label="Tasks done"
            value={totalDone}
            sub="all time"
          />
          <StatCard
            label="Due this week"
            value={totalPending}
            sub="across all interests"
          />
        </div>

        {/* Overall analytics summary strip */}
        {summary && (summary.TOTAL_TASKS > 0 || summary.TOTAL_MILESTONES > 0) && (
          <div style={{
            background: 'white',
            border: '1px solid var(--paper-3)',
            borderRadius: '14px',
            padding: '1rem 1.25rem',
            marginBottom: '2rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
          }} className="fade-up fade-up-2">
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
              <span>
                Overall tasks: <strong>{Math.round(summary.OVERALL_TASK_PCT || 0)}%</strong> ({summary.DONE_TASKS || 0}/{summary.TOTAL_TASKS || 0})
              </span>
              <span>
                Milestones: <strong>{Math.round(summary.MILESTONE_PCT || 0)}%</strong> ({summary.ACHIEVED_MILESTONES || 0}/{summary.TOTAL_MILESTONES || 0})
              </span>
              {(summary.OVERDUE_TASKS || 0) > 0 && (
                <span style={{ color: 'var(--red)', fontWeight: 600 }}>
                  {summary.OVERDUE_TASKS} overdue
                </span>
              )}
            </div>
            <Link to="/history" style={{ fontSize: '0.825rem', fontWeight: 600, color: 'var(--ink)', textDecoration: 'underline' }}>
              History &amp; analytics →
            </Link>
          </div>
        )}
        {analyticsError && (
          <div style={{
            background: 'white',
            border: '1px solid var(--paper-3)',
            borderRadius: '14px',
            padding: '1rem 1.25rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            color: 'var(--red)',
            fontSize: '0.875rem',
            flexWrap: 'wrap',
          }} className="fade-up fade-up-2">
            {analyticsError}
            <button type="button" className="btn btn-ghost" onClick={retryAnalytics} style={{ fontSize: '0.78rem', padding: '0.2rem 0.6rem', marginLeft: 'auto' }}>Retry</button>
          </div>
        )}
        <ProgressStatusSection />

        {/* Roadmap cards */}
        {roadmaps.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            style={{
              background: 'white',
              border: '1.5px dashed var(--paper-3)',
              borderRadius: '16px',
              padding: '3rem',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '2rem', marginBottom: '1rem' }}>✦</div>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>No roadmaps yet</h2>
            <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
              Add your first interest to get a personalized learning roadmap.
            </p>
            <button className="btn btn-primary" onClick={() => navigate('/onboarding')}>
              Add your first interest →
            </button>
          </motion.div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.1rem' }}>Your roadmaps</h2>
              <button className="btn btn-ghost" onClick={() => navigate('/onboarding')}
                style={{ fontSize: '0.825rem', padding: '0.4rem 0.9rem' }}>
                + Add interest
              </button>
            </div>
            <div style={{ display: 'grid', gap: '12px' }}>
              {roadmaps.map((r, i) => (
                <RoadmapCard
                  key={r.ROADMAP_ID}
                  roadmap={r}
                  index={i}
                  onAction={(rm, actionMode) => {
                    setModalTarget(rm);
                    setModalMode(actionMode);
                  }}
                />
              ))}
            </div>
          </>
        )}

        {/* Activity log */}
        {data?.activityLog?.length > 0 && (
          <div style={{ marginTop: '2.5rem' }} className="fade-up fade-up-4">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.1rem' }}>Recent activity</h2>
              <Link to="/history" style={{ fontSize: '0.825rem', color: 'var(--ink-3)', textDecoration: 'underline' }}>
                View full history →
              </Link>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {data.activityLog.slice(0, 8).map((log, i) => (
                <div key={log.LOG_ID || i} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  background: 'white',
                  border: '1px solid var(--paper-3)',
                  borderRadius: '10px',
                  fontSize: '0.85rem',
                  flexWrap: 'wrap',
                }}>
                  <div style={{
                    width: '8px', height: '8px',
                    borderRadius: '50%',
                    background: log.ACTION_TYPE === 'TASK_COMPLETE' || log.ACTION_TYPE === 'WEEK_COMPLETED' || log.ACTION_TYPE === 'ROADMAP_COMPLETED'
                      ? 'var(--green)'
                      : log.ACTION_TYPE === 'MILESTONE_ACHIEVED' || log.ACTION_TYPE === 'WEEK_ADVANCED'
                      ? 'var(--blue)'
                      : log.ACTION_TYPE === 'ROADMAP_REGENERATED'
                      ? 'var(--amber)'
                      : 'var(--ink-3)',
                    flexShrink: 0,
                  }} />
                  <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>{log.ACTION_TYPE}</span>
                  <span style={{ flex: 1, color: 'var(--ink-2)' }}>{log.LOG_MESSAGE}</span>
                  {(log.OLD_VALUE || log.NEW_VALUE) && (
                    <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>
                      {log.OLD_VALUE || '—'} → {log.NEW_VALUE || '—'}
                    </span>
                  )}
                  <span style={{ color: 'var(--ink-4)', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {new Date(log.LOGGED_AT).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>

      <InterestActionModal
        target={modalTarget}
        mode={modalMode}
        onClose={() => { setModalTarget(null); setModalMode(null); }}
        onCompleted={handleActionCompleted}
      />
    </AppLayout>
  );
}
