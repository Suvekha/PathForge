import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../api';

export default function AuthPage() {
  const [mode,    setMode]    = useState('login'); // 'login' | 'register'
  const [form,    setForm]    = useState({ fullName: '', email: '', password: '' });
  const [error,   setError]   = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate  = useNavigate();

  const handle = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const fn   = mode === 'login' ? authApi.login : authApi.register;
      const payload = mode === 'login'
        ? { email: form.email, password: form.password }
        : form;
      const { data } = await fn(payload);
      login(data);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
    }}>
      {/* Left panel — brand */}
      <div style={{
        background: 'var(--ink)',
        color: 'white',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '4rem',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Decorative circles */}
        <div style={{
          position: 'absolute', top: '-80px', right: '-80px',
          width: '320px', height: '320px',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: '50%',
        }} />
        <div style={{
          position: 'absolute', bottom: '60px', left: '-100px',
          width: '260px', height: '260px',
          border: '1px solid rgba(255,255,255,0.05)',
          borderRadius: '50%',
        }} />

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '3rem',
          }}>
            <div style={{
              width: '36px', height: '36px',
              background: 'white',
              borderRadius: '10px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '18px',
            }}>⬡</div>
            <span style={{ fontFamily: 'Syne', fontWeight: 700, fontSize: '1.1rem' }}>
              PathForge
            </span>
          </div>

          <h1 style={{
            fontFamily: 'Syne',
            fontSize: '3rem',
            fontWeight: 800,
            lineHeight: 1.1,
            marginBottom: '1.5rem',
          }}>
            Your personal<br />
            <span style={{ color: 'rgba(255,255,255,0.45)' }}>tracking engine.</span>
          </h1>

          <p style={{ color: 'rgba(255,255,255,0.55)', fontSize: '1rem', lineHeight: 1.7, maxWidth: '380px' }}>
            Roadmaps tailored to your level, timeline, and goals.
            Track every step. Celebrate every win.
          </p>

          <div style={{ marginTop: '3rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {[
              ['⬡', 'Personalized week-by-week schedules'],
              ['⬡', 'Multiple interests, one smart dashboard'],
              ['⬡', 'Streak tracking & real celebrations'],
            ].map(([icon, text]) => (
              <div key={text} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ opacity: 0.4, fontSize: '0.75rem' }}>{icon}</span>
                <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem' }}>{text}</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Right panel — form */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '4rem 3rem',
        background: 'var(--paper)',
      }}>
        <motion.div
          key={mode}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35 }}
          style={{ width: '100%', maxWidth: '400px' }}
        >
          <h2 style={{ fontFamily: 'Syne', fontSize: '1.75rem', marginBottom: '0.5rem' }}>
            {mode === 'login' ? 'Welcome back' : 'Create account'}
          </h2>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.9rem', marginBottom: '2rem' }}>
            {mode === 'login'
              ? 'Sign in to continue your learning journey'
              : 'Start building your personalized roadmap today'}
          </p>

          <form onSubmit={submit}>
            {mode === 'register' && (
              <div className="form-group">
                <label>Full name</label>
                <input
                  name="fullName"
                  placeholder="Your name"
                  value={form.fullName}
                  onChange={handle}
                  required
                  autoFocus={mode === 'register'}
                />
              </div>
            )}

            <div className="form-group">
              <label>Email</label>
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={handle}
                required
                autoFocus={mode === 'login'}
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                name="password"
                type="password"
                placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
                value={form.password}
                onChange={handle}
                required
              />
            </div>

            {error && (
              <div style={{
                background: 'var(--red-lt)',
                color: 'var(--red)',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius)',
                fontSize: '0.875rem',
                marginBottom: '1rem',
              }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{ width: '100%', justifyContent: 'center', padding: '0.8rem', fontSize: '0.95rem' }}
            >
              {loading
                ? <><div className="spinner" style={{ width: '16px', height: '16px' }} /> Processing...</>
                : mode === 'login' ? 'Sign in' : 'Create account'
              }
            </button>
          </form>

          <p style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem', color: 'var(--ink-3)' }}>
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              onClick={() => { setMode(m => m === 'login' ? 'register' : 'login'); setError(''); }}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--ink)', fontWeight: 600, textDecoration: 'underline',
                fontFamily: 'DM Sans',
              }}
            >
              {mode === 'login' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
