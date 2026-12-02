import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App';

vi.mock('../api', () => ({
  authApi: { login: vi.fn(), register: vi.fn(), profile: vi.fn() },
  roadmapApi: {}, progressApi: {}, mlApi: {},
}));

vi.mock('../pages/AuthPage', () => ({ default: () => <div data-testid="auth-page" /> }));
vi.mock('../pages/DashboardPage', () => ({ default: () => <div data-testid="dashboard-page" /> }));
vi.mock('../pages/OnboardingPage', () => ({ default: () => <div data-testid="onboarding-page" /> }));
vi.mock('../pages/TrackerPage', () => ({ default: () => <div data-testid="tracker-page" /> }));
vi.mock('../pages/MilestonesPage', () => ({ default: () => <div data-testid="milestones-page" /> }));
vi.mock('../pages/HistoryPage', () => ({ default: () => <div data-testid="history-page" /> }));
vi.mock('../pages/ProfilePage', () => ({ default: () => <div data-testid="profile-page" /> }));

const setRoute = (path) => window.history.pushState({}, '', path);

describe('App route guards', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('redirects unauthenticated user from /dashboard to login', async () => {
    setRoute('/dashboard');
    render(<App />);
    expect(await screen.findByTestId('auth-page')).toBeInTheDocument();
  });

  it('redirects authenticated user from /login to dashboard', async () => {
    localStorage.setItem('rmt_token', 'tok');
    localStorage.setItem('rmt_user', JSON.stringify({ fullName: 'Ada' }));
    setRoute('/login');
    render(<App />);
    expect(await screen.findByTestId('dashboard-page')).toBeInTheDocument();
  });

  it('renders protected page for authenticated user', async () => {
    localStorage.setItem('rmt_token', 'tok');
    localStorage.setItem('rmt_user', JSON.stringify({ fullName: 'Ada' }));
    setRoute('/profile');
    render(<App />);
    expect(await screen.findByTestId('profile-page')).toBeInTheDocument();
  });
});