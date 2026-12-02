import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';

vi.mock('../api', () => ({
  authApi: { login: vi.fn(), register: vi.fn(), profile: vi.fn() },
}));

function Consumer() {
  const { user, loading, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user">{user ? user.fullName : 'none'}</span>
      <button onClick={() => login({ token: 'tok', user: { fullName: 'Ada' } })}>login</button>
      <button onClick={logout}>logout</button>
    </div>
  );
}

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('initializes with no stored session', async () => {
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );
    expect(await screen.findByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
  });

  it('restores user from localStorage on mount', async () => {
    localStorage.setItem('rmt_token', 'tok');
    localStorage.setItem('rmt_user', JSON.stringify({ fullName: 'Grace' }));
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );
    expect(await screen.findByText('Grace')).toBeInTheDocument();
  });

  it('login stores token + user and updates state', async () => {
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );
    await screen.findByTestId('loading');
    await act(async () => {
      screen.getByText('login').click();
    });
    expect(screen.getByTestId('user')).toHaveTextContent('Ada');
    expect(localStorage.getItem('rmt_token')).toBe('tok');
    expect(JSON.parse(localStorage.getItem('rmt_user'))).toEqual({ fullName: 'Ada' });
  });

  it('logout clears storage and state', async () => {
    localStorage.setItem('rmt_token', 'tok');
    localStorage.setItem('rmt_user', JSON.stringify({ fullName: 'Grace' }));
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );
    await screen.findByText('Grace');
    await act(async () => {
      screen.getByText('logout').click();
    });
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(localStorage.getItem('rmt_token')).toBeNull();
    expect(localStorage.getItem('rmt_user')).toBeNull();
  });
});