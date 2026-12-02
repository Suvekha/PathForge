import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import { useToast } from '../components/Toast';
import { progressApi } from '../api';

function MilestoneCard({ milestone, onAchieve }) {
  const [loading, setLoading] = useState(false);
  const done = milestone.IS_ACHIEVED === 1;

  const handleAchieve = async () => {
    if (done || loading) return;
    setLoading(true);
    try {
      await onAchieve(milestone.MILESTONE_ID, milestone.MILESTONE_TITLE);
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      style={{
        background: done ? 'var(--green-lt)' : 'white',
        border: `1px solid ${done ? '#b7e4c7' : 'var(--paper-3)'}`,
        borderRadius: '14px',
        padding: '1.25rem 1.5rem',
        position: 'relative',
        overflow: 'hidden',
        transition: 'background 0.3s, border-color 0.3s',
      }}
    >
      {/* Month badge */}
      <div style={{
        position: 'absolute',
        top: '1rem', right: '1rem',
        background: done ? 'var(--green)' : 'var(--paper-2)',
        color: done ? 'white' : 'var(--ink-3)',
        fontSize: '0.72rem',
        fontWeight: 700,
        padding: '0.2rem 0.6rem',
        borderRadius: '999px',
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
      }}>
        Month {milestone.MONTH_NUMBER}
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.875rem' }}>
        {/* Icon */}
        <div style={{
          width: '40px', height: '40px',
          borderRadius: '10px',
          background: done ? 'var(--green)' : 'var(--paper-2)',
          color: done ? 'white' : 'var(--ink-3)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '1.1rem',
          flexShrink: 0,
          transition: 'all 0.3s',
        }}>
          {done ? '✓' : '◎'}
        </div>

        <div style={{ flex: 1, paddingRight: '4rem' }}>
          <div style={{
            fontWeight: 700,
            fontSize: '0.95rem',
            marginBottom: '0.3rem',
            color: done ? 'var(--green)' : 'var(--ink)',
          }}>
            {milestone.MILESTONE_TITLE}
          </div>
          {milestone.MILESTONE_DESC && (
            <div style={{ fontSize: '0.82rem', color: done ? '#2d6a4f' : 'var(--ink-3)', lineHeight: 1.55 }}>
              {milestone.MILESTONE_DESC}
            </div>
          )}
          {done && milestone.ACHIEVED_AT && (
            <div style={{ fontSize: '0.75rem', color: 'var(--green)', marginTop: '0.4rem', fontWeight: 500 }}>
              Achieved on {new Date(milestone.ACHIEVED_AT).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </div>
          )}
        </div>
      </div>

      {!done && (
        <button
          type="button"
          onClick={handleAchieve}
          disabled={loading}
          style={{
            marginTop: '1rem',
            marginLeft: '3.125rem',
            padding: '0.45rem 1rem',
            borderRadius: '8px',
            border: '1.5px solid var(--ink)',
            background: 'white',
            color: 'var(--ink)',
            fontSize: '0.8rem',
            fontWeight: 500,
            cursor: loading ? 'not-allowed' : 'pointer',
            fontFamily: 'DM Sans',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { if (!loading) { e.currentTarget.style.background = 'var(--ink)'; e.currentTarget.style.color = 'white'; } }}
          onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.color = 'var(--ink)'; }}
        >
          {loading ? <><div className="spinner" style={{ width: '14px', height: '14px', borderColor: 'rgba(0,0,0,0.2)', borderTopColor: 'var(--ink)' }} /> Marking...</> : 'Mark as achieved ✓'}
        </button>
      )}
    </motion.div>
  );
}

function RoadmapMilestones({ roadmap, onAchieve, onCountsChange }) {
  const [milestones, setMilestones] = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState('');

  const loadMilestones = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await progressApi.milestones(roadmap.ROADMAP_ID);
      const list = r.data.milestones || [];
      setMilestones(list);
      const achievedCount = list.filter(m => m.IS_ACHIEVED === 1).length;
      onCountsChange(roadmap.ROADMAP_ID, { achieved: achievedCount, total: list.length });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load milestones.');
    } finally {
      setLoading(false);
    }
  }, [roadmap.ROADMAP_ID, onCountsChange]);

  useEffect(() => {
    loadMilestones();
  }, [loadMilestones]);

  const handleAchieve = async (milestoneId, title) => {
    const result = await onAchieve(milestoneId, title, roadmap.INTEREST_NAME);
    if (result) {
      setMilestones(ms => {
        const updated = ms.map(m =>
          m.MILESTONE_ID === milestoneId
            ? { ...m, IS_ACHIEVED: 1, ACHIEVED_AT: m.ACHIEVED_AT || new Date().toISOString() }
            : m
        );
        const achievedCount = updated.filter(m => m.IS_ACHIEVED === 1).length;
        onCountsChange(roadmap.ROADMAP_ID, { achieved: achievedCount, total: updated.length });
        return updated;
      });
    }
  };

  const achieved = milestones.filter(m => m.IS_ACHIEVED === 1).length;
  const total    = milestones.length;
  const pct      = total > 0 ? Math.round((achieved / total) * 100) : 0;

  return (
    <div style={{ marginBottom: '2.5rem' }}>
      {/* Roadmap header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.1rem', flex: 1 }}>{roadmap.INTEREST_NAME}</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div className="progress-bar" style={{ width: '120px' }}>
            <div className={`progress-bar-fill ${pct === 100 ? 'green' : ''}`} style={{ width: `${pct}%` }} />
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>{achieved}/{total}</span>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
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
        }}>
          <span>{error}</span>
          <button type="button" className="btn btn-ghost" onClick={loadMilestones} style={{ padding: '0.25rem 0.7rem', fontSize: '0.78rem' }}>
            Retry
          </button>
        </div>
      ) : milestones.length === 0 ? (
        <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', padding: '1rem 0' }}>
          No milestones found for this roadmap.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {milestones.map(m => (
            <MilestoneCard
              key={m.MILESTONE_ID}
              milestone={m}
              onAchieve={handleAchieve}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function MilestonesPage() {
  const [roadmaps,       setRoadmaps]       = useState([]);
  const [milestoneStats, setMilestoneStats] = useState({});
  const [loading,        setLoading]        = useState(true);
  const [loadError,      setLoadError]      = useState('');
  const { celebrate, addToast } = useToast();

  const loadRoadmaps = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const r = await progressApi.dashboard();
      setRoadmaps(r.data.dashboard?.roadmaps || []);
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Could not load milestones.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoadmaps();
  }, [loadRoadmaps]);

  const handleCountsChange = useCallback((roadmapId, counts) => {
    setMilestoneStats(prev => ({ ...prev, [roadmapId]: counts }));
  }, []);

  const handleAchieve = async (milestoneId, title, interestName) => {
    try {
      const { data } = await progressApi.achieveMilestone(milestoneId, { milestoneTitle: title });
      if (data.success) {
        celebrate(data.celebration || `Milestone achieved in ${interestName}! Outstanding work!`);
        return true;
      }
      addToast(data.celebration || 'Already achieved!', 'default');
      return data.status === 'ALREADY_DONE';
    } catch (err) {
      addToast(err.response?.data?.message || 'Could not mark milestone. Try again.', 'error');
      return false;
    }
  };

  const totalAchieved   = Object.values(milestoneStats).reduce((s, c) => s + (c.achieved || 0), 0);
  const totalMilestones = Object.values(milestoneStats).reduce((s, c) => s + (c.total || 0), 0);
  const milestonePct    = totalMilestones > 0 ? Math.round((totalAchieved / totalMilestones) * 100) : 0;

  return (
    <AppLayout>
      <div className="fade-up">
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>Monthly milestones</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
            Big wins to aim for each month. Mark them when you get there.
          </p>
        </div>

        {roadmaps.length > 0 && totalMilestones > 0 && (
          <div style={{
            background: 'white',
            border: '1px solid var(--paper-3)',
            borderRadius: '14px',
            padding: '1.25rem 1.5rem',
            marginBottom: '2rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1.5rem',
            flexWrap: 'wrap',
          }} className="fade-up fade-up-1">
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Overall milestones
              </div>
              <div style={{ fontFamily: 'Syne', fontSize: '1.5rem', fontWeight: 800 }}>
                {totalAchieved}/{totalMilestones}
                <span style={{ fontSize: '0.9rem', color: 'var(--ink-3)', fontFamily: 'DM Sans', fontWeight: 400, marginLeft: '0.3rem' }}>
                  achieved
                </span>
              </div>
            </div>
            <div style={{ flex: 1, minWidth: '160px' }}>
              <div className="progress-bar" style={{ height: '10px' }}>
                <div
                  className={`progress-bar-fill ${milestonePct === 100 ? 'green' : ''}`}
                  style={{ width: `${milestonePct}%` }}
                />
              </div>
            </div>
            <div style={{
              fontFamily: 'Syne',
              fontSize: '1.5rem',
              fontWeight: 800,
              color: milestonePct === 100 ? 'var(--green)' : 'var(--ink)',
            }}>
              {milestonePct}%
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '3rem' }}>
            <div className="spinner spinner-dark" style={{ width: '32px', height: '32px' }} />
          </div>
        ) : loadError ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
            <p style={{ color: 'var(--red)', marginBottom: '1rem' }}>{loadError}</p>
            <button type="button" className="btn btn-primary" onClick={loadRoadmaps}>Retry</button>
          </div>
        ) : roadmaps.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '3rem',
            border: '1.5px dashed var(--paper-3)', borderRadius: '16px',
          }}>
            <p style={{ color: 'var(--ink-3)' }}>No active roadmaps yet. Add an interest to see your milestones.</p>
          </div>
        ) : (
          roadmaps.map(r => (
            <RoadmapMilestones
              key={r.ROADMAP_ID}
              roadmap={r}
              onAchieve={handleAchieve}
              onCountsChange={handleCountsChange}
            />
          ))
        )}
      </div>
    </AppLayout>
  );
}
