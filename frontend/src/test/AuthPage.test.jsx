import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import AuthPage from '../pages/AuthPage';

const mockNavigate = vi.fn();
const mockLogin = vi.fn();
const loginApi = vi.fn();
const registerApi = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ login: mockLogin }),
}));

vi.mock('../api', () => ({
  authApi: { login: (...a) => loginApi(...a), register: (...a) => registerApi(...a) },
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <AuthPage />
    </MemoryRouter>
  );

describe('AuthPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the login form by default', () => {
    renderPage();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('does not submit when required fields are empty', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(loginApi).not.toHaveBeenCalled();
  });

  it('logs in successfully and navigates to dashboard', async () => {
    const user = userEvent.setup();
    loginApi.mockResolvedValue({ data: { token: 'tok', user: { fullName: 'Ada' } } });
    renderPage();

    await user.type(screen.getByPlaceholderText('you@example.com'), 'ada@example.com');
    await user.type(screen.getByPlaceholderText('••••••••'), 'secret1');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(loginApi).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'secret1' }));
    expect(mockLogin).toHaveBeenCalledWith({ token: 'tok', user: { fullName: 'Ada' } });
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('shows an error message on failed login', async () => {
    const user = userEvent.setup();
    loginApi.mockRejectedValue({ response: { data: { message: 'Invalid password' } } });
    renderPage();

    await user.type(screen.getByPlaceholderText('you@example.com'), 'ada@example.com');
    await user.type(screen.getByPlaceholderText('••••••••'), 'wrong');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid password')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('toggles to register mode revealing the full name field', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByText('Sign up'));
    expect(await screen.findByPlaceholderText('Your name')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument();
  });
});