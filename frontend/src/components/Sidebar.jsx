import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { motion } from 'framer-motion';

const NavItem = ({ to, icon, label }) => (
  <NavLink
    to={to}
    style={({ isActive }) => ({
      display: 'flex',
      alignItems: 'center',
      gap: '0.75rem',
      padding: '0.65rem 0.875rem',
      borderRadius: '10px',
      textDecoration: 'none',
      fontSize: '0.9rem',
      fontWeight: 500,
      color: isActive ? 'var(--ink)' : 'var(--ink-3)',
      background: isActive ? 'var(--paper-2)' : 'transparent',
      transition: 'all 0.15s',
    })}
  >
    <span style={{ fontSize: '1rem', opacity: 0.8 }}>{icon}</span>
    {label}
  </NavLink>
);

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const initials = user?.fullName
    ? user.fullName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
    : '??';

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2.5rem' }}>
        <div style={{
          width: '32px', height: '32px',
          background: 'var(--ink)',
          borderRadius: '9px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'white', fontSize: '14px',
        }}>⬡</div>
        <span style={{ fontFamily: 'Syne', fontWeight: 700, fontSize: '1rem' }}>PathForge</span>
      </div>

      {/* Navigation */}
      <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
        <NavItem to="/dashboard"  icon="◈" label="Dashboard" />
        <NavItem to="/tracker"    icon="◉" label="Weekly tracker" />
        <NavItem to="/milestones" icon="◎" label="Milestones" />
        <NavItem to="/history"    icon="◷" label="History & analytics" />
        <NavItem to="/onboarding" icon="+" label="Add interest" />
        <NavItem to="/profile"    icon="○" label="Profile" />
      </nav>

      {/* User profile at bottom */}
      <div style={{
        borderTop: '1px solid var(--paper-3)',
        paddingTop: '1rem',
        marginTop: '1rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <div style={{
            width: '34px', height: '34px',
            borderRadius: '50%',
            background: 'var(--ink)',
            color: 'white',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '0.75rem',
            fontWeight: 700,
            flexShrink: 0,
          }}>{initials}</div>
          <div style={{ overflow: 'hidden' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user?.fullName}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--ink-4)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user?.email}
            </div>
          </div>
        </div>
        <button
          onClick={handleLogout}
          style={{
            width: '100%',
            padding: '0.5rem',
            background: 'none',
            border: '1px solid var(--paper-3)',
            borderRadius: '8px',
            fontSize: '0.8rem',
            color: 'var(--ink-3)',
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.target.style.background = 'var(--paper-2)'; e.target.style.color = 'var(--ink)'; }}
          onMouseLeave={e => { e.target.style.background = 'none'; e.target.style.color = 'var(--ink-3)'; }}
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
