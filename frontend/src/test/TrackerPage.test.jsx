import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TrackerPage from '../pages/TrackerPage';

const dashboardApi = vi.fn();
const weeklyTasksApi = vi.fn();

vi.mock('../api', () => ({
  progressApi: {
    dashboard: (...a) => dashboardApi(...a),
    weeklyTasks: (...a) => weeklyTasksApi(...a),
    completeTask: vi.fn(),
  },
  roadmapApi: { advanceWeek: vi.fn() },
}));

vi.mock('../components/Toast', () => ({
  useToast: () => ({ addToast: vi.fn(), celebrate: vi.fn() }),
}));

vi.mock('../components/AppLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <TrackerPage />
    </MemoryRouter>
  );

const sampleRoadmaps = {
  dashboard: {
    roadmaps: [
      { ROADMAP_ID: 1, INTEREST_NAME: 'Python', STATUS: 'active', CURRENT_WEEK: 2, TOTAL_WEEKS: 8, DONE_TASKS: 4, PENDING_TASKS: 3 },
    ],
  },
};

describe('TrackerPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    weeklyTasksApi.mockResolvedValue({ data: { tasks: [] } });
  });

  it('renders roadmap sections on success', async () => {
    dashboardApi.mockResolvedValue({ data: sampleRoadmaps });
    renderPage();
    expect(await screen.findByText('Python')).toBeInTheDocument();
    expect(screen.getByText('Weekly tracker')).toBeInTheDocument();
  });

  it('shows an empty state when there are no roadmaps', async () => {
    dashboardApi.mockResolvedValue({ data: { dashboard: { roadmaps: [] } } });
    renderPage();
    expect(await screen.findByText(/no active roadmaps to track/i)).toBeInTheDocument();
  });

  it('shows an error with Retry when loading fails', async () => {
    dashboardApi.mockRejectedValue({ response: { data: { message: 'Could not load weekly tracker.' } } });
    renderPage();
    expect(await screen.findByText('Could not load weekly tracker.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});