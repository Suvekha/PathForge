import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import AppLayout from '../components/AppLayout';
import InterestActionModal from '../components/InterestActionModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { authApi, roadmapApi } from '../api';

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { addToast, celebrate } = useToast();
  const [profile,     setProfile]     = useState(null);
  const [interests,   setInterests]   = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [profileError, setProfileError] = useState('');
  const [interestsError, setInterestsError] = useState('');
  const [modalTarget, setModalTarget] = useState(null);
  const [modalMode,   setModalMode]   = useState(null);

  const loadProfileData = useCallback(async () => {
    setProfileError('');
    setInterestsError('');

    // Load profile and interests independently so one failure
    // does not block the other.
    await Promise.allSettled([
      (async () => {
        try {
          const pRes = await authApi.profile();
          setProfile(pRes.data.user);
        } catch {
          setProfileError('Could not load your profile. Try again.');
        }
      })(),
      (async () => {
        try {
          const iRes = await roadmapApi.getInterests();
          setInterests(iRes.data.interests);
        } catch {
          setInterestsError('Could not load your interests. Try again.');
        }
      })(),
    ]);
    setLoading(false);
  }, []);

  const retryProfile = useCallback(async () => {
    setProfileError('');
    try {
      const pRes = await authApi.profile();
      setProfile(pRes.data.user);
    } catch {
      setProfileError('Could not load your profile. Try again.');
    }
  }, []);

  const retryInterests = useCallback(async () => {
    setInterestsError('');
    try {
      const iRes = await roadmapApi.getInterests();
      setInterests(iRes.data.interests);
    } catch {
      setInterestsError('Could not load your interests. Try again.');
    }
  }, []);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  const handleActionCompleted = async ({ mode, interestName }) => {
    await loadProfileData();
    if (mode === 'regenerate') {
      celebrate(`Regenerated your ${interestName} roadmap!`);
    } else {
      addToast(`"${interestName}" has been deactivated. History preserved.`, 'success');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const initials = user?.fullName
    ? user.fullName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
    : '??';

  const LEVEL_BADGE = {
    beginner:     { label: 'Beginner',     cls: 'badge-blue' },
    intermediate: { label: 'Intermediate', cls: 'badge-amber' },
    advanced:     { label: 'Advanced',     cls: 'badge-purple' },
  };

  return (
    <AppLayout>
      <div className="fade-up" style={{ maxWidth: '600px' }}>
        <div style={{ marginBottom: '2rem' }}>
          <h1 style={{ fontSize: '1.75rem' }}>Profile</h1>
        </div>

        {/* User card */}
        <div className="card fade-up fade-up-1" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{
              width: '60px', height: '60px',
              borderRadius: '50%',
              background: 'var(--ink)',
              color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Syne',
              fontSize: '1.2rem',
              fontWeight: 700,
            }}>{initials}</div>
            <div>
              <h2 style={{ fontSize: '1.2rem', marginBottom: '0.2rem' }}>{user?.fullName}</h2>
              <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem' }}>{user?.email}</p>
            </div>
          </div>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem' }}>
              <div className="spinner spinner-dark" />
            </div>
          ) : profileError ? (
            <div style={{ color: 'var(--red)', textAlign: 'center', padding: '1rem' }}>
              {profileError}
              <button type="button" className="btn btn-ghost" onClick={retryProfile} style={{ marginTop: '0.5rem' }}>Retry</button>
            </div>
          ) : profile && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '12px',
            }}>
              {[
                ['Streak',      profile.STREAK_COUNT || 0, 'days'],
                ['Tasks done',  profile.TOTAL_TASKS_DONE || 0, 'total'],
                ['Interests',   profile.TOTAL_INTERESTS || 0, 'active'],
              ].map(([label, val, sub]) => (
                <div key={label} style={{
                  background: 'var(--paper-2)',
                  borderRadius: '10px',
                  padding: '0.875rem',
                  textAlign: 'center',
                }}>
                  <div style={{ fontFamily: 'Syne', fontSize: '1.6rem', fontWeight: 800 }}>{val}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-4)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--ink-4)' }}>{sub}</div>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: '1.25rem', paddingTop: '1.25rem', borderTop: '1px solid var(--paper-2)' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-4)', marginBottom: '0.3rem' }}>Member since</div>
            <div style={{ fontSize: '0.875rem' }}>
              {profile ? new Date(profile.CREATED_AT).toLocaleDateString('en-IN', {
                day: 'numeric', month: 'long', year: 'numeric'
              }) : '—'}
            </div>
          </div>
        </div>

        {/* Interests list */}
        <div className="fade-up fade-up-2" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.875rem' }}>
            <h2 style={{ fontSize: '1.1rem' }}>Your interests</h2>
            <button
              className="btn btn-ghost"
              onClick={() => navigate('/onboarding')}
              style={{ fontSize: '0.8rem', padding: '0.4rem 0.875rem' }}
            >
              + Add new
            </button>
          </div>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
              <div className="spinner spinner-dark" />
            </div>
          ) : interestsError ? (
            <div style={{ color: 'var(--red)', textAlign: 'center', padding: '2rem' }}>
              {interestsError}
              <button type="button" className="btn btn-ghost" onClick={retryInterests} style={{ marginTop: '1rem' }}>Retry</button>
            </div>
          ) : interests.length === 0 ? (
            <div style={{
              border: '1.5px dashed var(--paper-3)',
              borderRadius: '14px',
              padding: '2rem',
              textAlign: 'center',
              color: 'var(--ink-3)',
              fontSize: '0.875rem',
            }}>
              No interests added yet.
              <button className="btn btn-primary" onClick={() => navigate('/onboarding')}
                style={{ display: 'block', margin: '1rem auto 0' }}>
                Add your first interest →
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {interests.map((interest, i) => {
                const badge = LEVEL_BADGE[interest.SKILL_LEVEL] || { label: interest.SKILL_LEVEL, cls: 'badge-gray' };
                const pct   = Math.min(Math.round(interest.PROGRESS_PCT || 0), 100);
                return (
                  <motion.div
                    key={interest.INTEREST_ID}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06 }}
                    style={{
                      background: 'white',
                      border: '1px solid var(--paper-3)',
                      borderRadius: '14px',
                      padding: '1.1rem 1.25rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                          {interest.INTEREST_NAME}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className={`badge ${badge.cls}`}>{badge.label}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--ink-4)' }}>
                            {interest.TARGET_WEEKS} weeks
                          </span>
                          {interest.ROADMAP_STATUS && (
                            <span className="badge badge-gray" style={{ textTransform: 'capitalize' }}>
                              {interest.ROADMAP_STATUS}
                            </span>
                          )}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: pct === 100 ? 'var(--green)' : 'var(--ink)' }}>
                        {pct}%
                      </span>
                    </div>

                    <div className="progress-bar">
                      <div
                        className={`progress-bar-fill ${pct === 100 ? 'green' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {interest.AI_SUMMARY && (
                      <p style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: '0.6rem', lineHeight: 1.5 }}>
                        {interest.AI_SUMMARY}
                      </p>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.85rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => { setModalTarget(interest); setModalMode('regenerate'); }}
                        style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => { setModalTarget(interest); setModalMode('deactivate'); }}
                        style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', color: 'var(--red)' }}
                      >
                        Deactivate
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sign out */}
        <div className="fade-up fade-up-3">
          <button
            onClick={handleLogout}
            style={{
              width: '100%',
              padding: '0.75rem',
              border: '1px solid var(--paper-3)',
              borderRadius: '12px',
              background: 'white',
              color: 'var(--ink-3)',
              fontSize: '0.875rem',
              cursor: 'pointer',
              fontFamily: 'DM Sans',
              transition: 'all 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--red)'; e.currentTarget.style.color = 'var(--red)'; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--paper-3)'; e.currentTarget.style.color = 'var(--ink-3)'; }}
          >
            Sign out
          </button>
        </div>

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
