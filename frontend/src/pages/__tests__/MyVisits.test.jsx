import { render, screen, fireEvent } from '@testing-library/react';
import MyVisits from '../MyVisits';
import axiosInstance from '../../axiosConfig';

jest.mock('../../axiosConfig', () => {
  const mockAxios = {
    get: jest.fn(),
  };
  return {
    __esModule: true,
    default: mockAxios,
    errorMessage: (err, fallback = 'Something went wrong. Please try again.') =>
      (err && err.response && err.response.data && err.response.data.message) || fallback,
  };
});

describe('Member MyVisits page (FR-12, GMA-38)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the empty state when the member has no recorded visits', async () => {
    axiosInstance.get.mockResolvedValueOnce({ data: [] });

    render(<MyVisits />);

    expect(await screen.findByText('No visits yet')).toBeInTheDocument();
    expect(axiosInstance.get).toHaveBeenCalledWith('/api/checkins/mine');
  });

  it('renders the member visit history with plan names', async () => {
    axiosInstance.get.mockResolvedValueOnce({
      data: [
        { _id: 'v2', gymDay: '2026-12-18', checkedInAt: '2026-12-18T00:30:00.000Z', planName: 'Monthly Standard' },
        { _id: 'v1', gymDay: '2026-12-17', checkedInAt: '2026-12-17T01:15:00.000Z' },
      ],
    });

    render(<MyVisits />);

    expect(await screen.findByText('Monthly Standard')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows an error alert if visits fail to load and allows dismissing it', async () => {
    axiosInstance.get.mockRejectedValueOnce(new Error('Server offline'));

    render(<MyVisits />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your visits.');
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
