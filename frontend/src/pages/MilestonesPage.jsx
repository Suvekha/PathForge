import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import AppLayout from '../components/AppLayout';
import { useToast } from '../components/Toast';
import { progressApi, roadmapApi } from '../api';

function MilestoneCard({ milestone, onAchieve, interestName }) {
  const [loading, setLoading] = useState(false);
  const done = milestone.IS_ACHIEVED === 1;

  const handleAchieve = async () => {
    if (done || loading) return;
    setLoading(true);
    await onAchieve(milestone.MILESTONE_ID, milestone.MILESTONE_TITLE);
    setLoading(false);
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
            textDecoration: done ? 'none' : 'none',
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
            cursor: 'pointer',
            fontFamily: 'DM Sans',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--ink)'; e.currentTarget.style.color = 'white'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'white'; e.currentTarget.style.color = 'var(--ink)'; }}
        >
          {loading ? <><div className="spinner" style={{ width: '14px', height: '14px', borderColor: 'rgba(0,0,0,0.2)', borderTopColor: 'var(--ink)' }} /> Marking...</> : 'Mark as achieved ✓'}
        </button>
      )}
    </motion.div>
  );
}

function RoadmapMilestones({ roadmap, onAchieve }) {
  const [milestones, setMilestones] = useState([]);
  const [loading,    setLoading]    = useState(true);

  useEffect(() => {
    progressApi.milestones(roadmap.ROADMAP_ID)
      .then(r => setMilestones(r.data.milestones))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roadmap.ROADMAP_ID]);

  const handleAchieve = async (milestoneId, title) => {
    const result = await onAchieve(milestoneId, title, roadmap.INTEREST_NAME);
    if (result) {
      setMilestones(ms => ms.map(m =>
        m.MILESTONE_ID === milestoneId
          ? { ...m, IS_ACHIEVED: 1, ACHIEVED_AT: new Date() }
          : m
      ));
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
              interestName={roadmap.INTEREST_NAME}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function MilestonesPage() {
  const [roadmaps, setRoadmaps] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const { celebrate, addToast } = useToast();

  useEffect(() => {
    progressApi.dashboard()
      .then(r => setRoadmaps(r.data.dashboard?.roadmaps || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleAchieve = async (milestoneId, title, interestName) => {
    try {
      const { data } = await progressApi.achieveMilestone(milestoneId, { milestoneTitle: title });
      if (data.success) {
        celebrate(data.celebration || `Milestone achieved in ${interestName}! Outstanding work!`);
        return true;
      } else {
        addToast(data.celebration || 'Already achieved!', 'default');
        return false;
      }
    } catch {
      addToast('Could not mark milestone. Try again.', 'error');
      return false;
    }
  };

  const totalAchieved = 0; // Would sum from all roadmaps

  return (
    <AppLayout>
      <div className="fade-up">
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.4rem' }}>Monthly milestones</h1>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem' }}>
            Big wins to aim for each month. Mark them when you get there.
          </p>
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '3rem' }}>
            <div className="spinner spinner-dark" style={{ width: '32px', height: '32px' }} />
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
            <RoadmapMilestones key={r.ROADMAP_ID} roadmap={r} onAchieve={handleAchieve} />
          ))
        )}
      </div>
    </AppLayout>
  );
}
