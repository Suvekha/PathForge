import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import DashboardPage from '../pages/DashboardPage';

const dashboardApi = vi.fn();
const weeklyMessageApi = vi.fn();
const analyticsApi = vi.fn();

vi.mock('../api', () => ({
  progressApi: {
    dashboard: (...a) => dashboardApi(...a),
    weeklyMessage: (...a) => weeklyMessageApi(...a),
    analytics: (...a) => analyticsApi(...a),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { fullName: 'Ada Lovelace' } }),
}));

vi.mock('../components/Toast', () => ({
  useToast: () => ({ addToast: vi.fn(), celebrate: vi.fn() }),
}));

vi.mock('../components/AppLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

vi.mock('../components/ProgressStatusSection', () => ({
  default: () => <div data-testid="progress-status" />,
}));

vi.mock('../components/InterestActionModal', () => ({
  default: () => null,
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>
  );

const sampleDashboard = {
  dashboard: {
    roadmaps: [
      { ROADMAP_ID: 1, INTEREST_NAME: 'Python', SKILL_LEVEL: 'beginner', STATUS: 'active', CURRENT_WEEK: 2, TOTAL_WEEKS: 8, PROGRESS_PCT: 40, DONE_TASKS: 4, PENDING_TASKS: 3, INTEREST_ID: 9 },
    ],
    streak: 3,
    totalDone: 12,
    activityLog: [],
  },
};

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    weeklyMessageApi.mockResolvedValue({ data: { message: 'Keep going!' } });
    analyticsApi.mockResolvedValue({ data: { analytics: { summary: {} } } });
  });

  it('shows a loading spinner initially', () => {
    dashboardApi.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    expect(container.querySelector('.spinner')).toBeInTheDocument();
  });

  it('renders dashboard data on success', async () => {
    dashboardApi.mockResolvedValue({ data: sampleDashboard });
    renderPage();
    expect(await screen.findByText(/Ada/i)).toBeInTheDocument();
    expect(screen.getByText('Python')).toBeInTheDocument();
    expect(screen.getByText('Active roadmaps')).toBeInTheDocument();
  });

  it('shows an error with Retry when the dashboard request fails', async () => {
    const user = userEvent.setup();
    dashboardApi.mockRejectedValueOnce({ response: { data: { message: 'Could not load dashboard.' } } });
    renderPage();

    expect(await screen.findByText('Could not load dashboard.')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: /retry/i });
    dashboardApi.mockResolvedValue({ data: sampleDashboard });
    await user.click(retry);
    await waitFor(() => expect(dashboardApi).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Python')).toBeInTheDocument();
  });
});