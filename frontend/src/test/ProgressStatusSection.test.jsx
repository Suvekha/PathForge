import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProgressStatusSection from '../components/ProgressStatusSection';

const { progressStatusApi, addToastMock } = vi.hoisted(() => ({
  progressStatusApi: vi.fn(),
  addToastMock: vi.fn(),
}));

vi.mock('../api', () => ({
  mlApi: { progressStatus: progressStatusApi },
}));

vi.mock('../components/Toast', () => ({
  useToast: () => ({ addToast: addToastMock }),
}));

const normalResponse = {
  data: {
    success: true,
    roadmapsAnalyzed: 2,
    insufficientData: false,
    features: {
      task_completion_pct: 0.65,
      weekly_completion_rate: 0.5,
      overdue_tasks: 1,
      streak_count: 4,
      milestone_completion_pct: 0.5,
      progress_vs_planned: 1.2,
    },
    prediction: {
      category: 'On Track',
      probabilities: { 'On Track': 0.8, 'At Risk': 0.15, 'Needs Attention': 0.05 },
    },
    explanation: { path_conditions: ['task_completion_pct > 0.5 (go right)'] },
  },
};

const insufficientResponse = {
  data: {
    success: true,
    roadmapsAnalyzed: 0,
    insufficientData: true,
    insufficientDataReason: 'no_active_roadmaps',
    features: {
      task_completion_pct: 0,
      weekly_completion_rate: 0,
      overdue_tasks: 0,
      streak_count: 0,
      milestone_completion_pct: 0,
      progress_vs_planned: null,
    },
    message: 'No active roadmaps found. Add an interest to get a progress classification.',
  },
};

describe('ProgressStatusSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a normal classification', async () => {
    progressStatusApi.mockResolvedValue(normalResponse);
    render(<ProgressStatusSection />);
    expect(await screen.findByText('ML progress classification')).toBeInTheDocument();
    expect(screen.getByText('Classification confidence')).toBeInTheDocument();
    expect(screen.getByText('Features used')).toBeInTheDocument();
    expect(screen.getAllByText('On Track').length).toBeGreaterThan(0);
  });

  it('renders insufficient-data state without a category badge', async () => {
    progressStatusApi.mockResolvedValue(insufficientResponse);
    render(<ProgressStatusSection />);
    expect(await screen.findByText('Insufficient data for classification')).toBeInTheDocument();
    expect(screen.queryByText('Classification confidence')).not.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    progressStatusApi.mockRejectedValue({ response: { data: { message: 'ML prediction service unavailable' } } });
    render(<ProgressStatusSection />);
    expect(await screen.findByText('Progress classification unavailable')).toBeInTheDocument();
    expect(screen.getByText('ML prediction service unavailable')).toBeInTheDocument();
  });
});