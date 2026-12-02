import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import HistoryPage from '../pages/HistoryPage';

const getHistoryApi = vi.fn();
const analyticsApi = vi.fn();
const historyApi = vi.fn();

vi.mock('../api', () => ({
  roadmapApi: { getHistory: (...a) => getHistoryApi(...a) },
  progressApi: {
    analytics: (...a) => analyticsApi(...a),
    history: (...a) => historyApi(...a),
  },
}));

vi.mock('../components/AppLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

const sampleHistory = {
  history: [
    { ROADMAP_ID: 1, INTEREST_NAME: 'Python', SKILL_LEVEL: 'beginner', STATUS: 'active', EFFECTIVE_STATUS: 'active', CURRENT_WEEK: 2, TOTAL_WEEKS: 8, PROGRESS_PCT: 40, DONE_TASKS: 4, TOTAL_TASKS: 10, ACHIEVED_MILESTONES: 1, TOTAL_MILESTONES: 2, MILESTONE_PCT: 50, CREATED_AT: '2026-01-01' },
  ],
};

describe('HistoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getHistoryApi.mockResolvedValue({ data: sampleHistory });
    analyticsApi.mockResolvedValue({ data: { analytics: { summary: {}, weeklyTrend: [], roadmapComparison: [], overdueTasks: [] } } });
    historyApi.mockResolvedValue({ data: { logs: [] } });
  });

  it('renders roadmap history on success', async () => {
    render(<HistoryPage />);
    expect(await screen.findByText('Python')).toBeInTheDocument();
    expect(screen.getByText('History & analytics')).toBeInTheDocument();
  });

  it('switches to the audit tab', async () => {
    const user = userEvent.setup();
    render(<HistoryPage />);
    await screen.findByText('Python');
    await user.click(screen.getByRole('button', { name: /audit & activity/i }));
    expect(await screen.findByText(/no audit events found/i)).toBeInTheDocument();
  });

  it('shows an error with Retry when loading fails', async () => {
    getHistoryApi.mockRejectedValue({ response: { data: { message: 'Could not load history and analytics.' } } });
    render(<HistoryPage />);
    expect(await screen.findByText('Could not load history and analytics.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});