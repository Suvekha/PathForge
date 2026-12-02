import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { roadmapApi } from '../api';

const SKILL_LEVELS = [
  { value: 'beginner',     label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced',     label: 'Advanced' },
];

const DEPTH_OPTIONS = {
  goal:  ['Get a job / career change', 'Build personal projects', 'Academic / research', 'General curiosity & fun'],
  style: ['Videos & tutorials', 'Books & documentation', 'Hands-on projects', 'Mix of everything'],
  depth: ['Surface-level overview', 'Solid working knowledge', 'Professional-grade mastery', 'Expert / cutting-edge'],
  time:  ['1–3 hours', '4–7 hours', '8–15 hours', '15+ hours'],
};

const parseDepthAnswers = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }
  return {};
};

export default function InterestActionModal({ target, mode, onClose, onCompleted }) {
  const [skillLevel,   setSkillLevel]   = useState('beginner');
  const [targetWeeks,  setTargetWeeks]  = useState(12);
  const [depthAnswers, setDepthAnswers] = useState({});
  const [submitting,   setSubmitting]   = useState(false);
  const [error,        setError]        = useState('');

  useEffect(() => {
    if (!target) return;
    setSkillLevel((target.SKILL_LEVEL || 'beginner').toLowerCase());
    setTargetWeeks(Number(target.TARGET_WEEKS || target.TOTAL_WEEKS || 12));
    setDepthAnswers(parseDepthAnswers(target.DEPTH_ANSWERS));
    setError('');
    setSubmitting(false);
  }, [target, mode]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, submitting, onClose]);

  if (!target || !mode) return null;

  const isRegenerate = mode === 'regenerate';
  const interestId = target.INTEREST_ID;
  const interestName = target.INTEREST_NAME;

  const handleConfirm = async () => {
    if (submitting) return;
    if (!interestId) {
      setError('Interest identifier is missing. Please refresh the page.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      if (isRegenerate) {
        const { data } = await roadmapApi.regenerateInterest(interestId, {
          skillLevel,
          targetWeeks,
          depthAnswers,
        });
        await onCompleted({ mode: 'regenerate', interestName, data });
      } else {
        const { data } = await roadmapApi.deactivateInterest(interestId);
        await onCompleted({ mode: 'deactivate', interestName, data });
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        onClick={() => !submitting && onClose()}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(13, 13, 13, 0.45)',
          backdropFilter: 'blur(2px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          zIndex: 1000,
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
          className="card"
          style={{
            width: '100%',
            maxWidth: isRegenerate ? '520px' : '440px',
            maxHeight: '90vh',
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
            <h2 style={{ fontSize: '1.25rem' }}>
              {isRegenerate ? `Regenerate ${interestName}` : `Deactivate ${interestName}?`}
            </h2>
            <button
              type="button"
              onClick={() => !submitting && onClose()}
              disabled={submitting}
              aria-label="Close dialog"
              style={{
                background: 'none',
                border: 'none',
                fontSize: '1.1rem',
                color: 'var(--ink-3)',
                cursor: submitting ? 'not-allowed' : 'pointer',
                padding: '0.2rem 0.4rem',
              }}
            >
              ✕
            </button>
          </div>

          <p style={{ fontSize: '0.85rem', color: 'var(--ink-3)', lineHeight: 1.55, marginBottom: '1.25rem' }}>
            {isRegenerate
              ? 'Confirm to archive your current active roadmap and generate a new schedule with fresh weekly tasks and milestones. Your past progress logs and history will be preserved.'
              : 'Your active roadmap will be paused and hidden from your dashboard and weekly tracker. All completed tasks, milestones, and progress logs will be preserved.'}
          </p>

          {isRegenerate && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <label>Skill level</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {SKILL_LEVELS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      disabled={submitting}
                      onClick={() => setSkillLevel(value)}
                      style={{
                        padding: '0.5rem',
                        borderRadius: '10px',
                        border: `1.5px solid ${skillLevel === value ? 'var(--ink)' : 'var(--paper-3)'}`,
                        background: skillLevel === value ? 'var(--ink)' : 'white',
                        color: skillLevel === value ? 'white' : 'var(--ink)',
                        fontSize: '0.825rem',
                        fontWeight: 500,
                        cursor: submitting ? 'not-allowed' : 'pointer',
                        fontFamily: 'DM Sans',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ marginBottom: 0 }}>Timeline (weeks)</label>
                  <span style={{ fontFamily: 'Syne', fontWeight: 700, fontSize: '0.95rem' }}>{targetWeeks}w</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="52"
                  step="1"
                  disabled={submitting}
                  value={Math.min(52, Math.max(1, targetWeeks))}
                  onChange={(e) => setTargetWeeks(Number(e.target.value))}
                  style={{ padding: 0, border: 'none', accentColor: 'var(--ink)', cursor: 'pointer' }}
                />
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                  {[2, 4, 8, 12, 16, 24].map((w) => (
                    <button
                      key={w}
                      type="button"
                      disabled={submitting}
                      onClick={() => setTargetWeeks(w)}
                      style={{
                        padding: '0.25rem 0.65rem',
                        borderRadius: '999px',
                        border: `1px solid ${targetWeeks === w ? 'var(--ink)' : 'var(--paper-3)'}`,
                        background: targetWeeks === w ? 'var(--ink)' : 'white',
                        color: targetWeeks === w ? 'white' : 'var(--ink-3)',
                        fontSize: '0.75rem',
                        cursor: submitting ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {w}w
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label>Weekly time</label>
                  <select
                    disabled={submitting}
                    value={depthAnswers.time || ''}
                    onChange={(e) => setDepthAnswers((a) => ({ ...a, time: e.target.value }))}
                  >
                    <option value="">Keep default</option>
                    {DEPTH_OPTIONS.time.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Learning style</label>
                  <select
                    disabled={submitting}
                    value={depthAnswers.style || ''}
                    onChange={(e) => setDepthAnswers((a) => ({ ...a, style: e.target.value }))}
                  >
                    <option value="">Keep default</option>
                    {DEPTH_OPTIONS.style.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Depth</label>
                  <select
                    disabled={submitting}
                    value={depthAnswers.depth || ''}
                    onChange={(e) => setDepthAnswers((a) => ({ ...a, depth: e.target.value }))}
                  >
                    <option value="">Keep default</option>
                    {DEPTH_OPTIONS.depth.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Primary goal</label>
                  <select
                    disabled={submitting}
                    value={depthAnswers.goal || ''}
                    onChange={(e) => setDepthAnswers((a) => ({ ...a, goal: e.target.value }))}
                  >
                    <option value="">Keep default</option>
                    {DEPTH_OPTIONS.goal.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div style={{
              background: 'var(--red-lt)',
              color: 'var(--red)',
              padding: '0.65rem 0.9rem',
              borderRadius: '10px',
              fontSize: '0.825rem',
              marginBottom: '1rem',
            }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="btn"
              style={{
                background: isRegenerate ? 'var(--ink)' : 'var(--red)',
                color: 'white',
                borderColor: isRegenerate ? 'var(--ink)' : 'var(--red)',
                opacity: submitting ? 0.75 : 1,
                cursor: submitting ? 'not-allowed' : 'pointer',
              }}
            >
              {submitting ? (
                <>
                  <div className="spinner" style={{ width: '14px', height: '14px' }} />
                  {isRegenerate ? 'Regenerating...' : 'Deactivating...'}
                </>
              ) : (
                isRegenerate ? 'Confirm regenerate' : 'Confirm deactivate'
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

