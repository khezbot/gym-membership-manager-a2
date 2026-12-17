import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CheckIn from '../admin/CheckIn';
import axiosInstance from '../../axiosConfig';

jest.mock('../../axiosConfig', () => {
  const mockAxios = {
    get: jest.fn(),
    post: jest.fn(),
  };
  return {
    __esModule: true,
    default: mockAxios,
    errorMessage: (err, fallback = 'Something went wrong. Please try again.') =>
      (err && err.response && err.response.data && err.response.data.message) || fallback,
  };
});

describe('Front-desk CheckIn page (FR-12, NFR-08, GMA-38)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the empty state when no one has checked in today and disables submit for blank email', async () => {
    axiosInstance.get.mockResolvedValueOnce({ data: { gymDay: '2026-12-18', count: 0, checkIns: [] } });

    render(<CheckIn />);

    expect(await screen.findByText('No one has checked in yet today')).toBeInTheDocument();
    expect(screen.getByText('Checked in today (2026-12-18)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /check in/i })).toBeDisabled();
  });

  it("renders today's check-in rows with member name, email, and plan", async () => {
    axiosInstance.get.mockResolvedValueOnce({
      data: {
        gymDay: '2026-12-18',
        count: 1,
        checkIns: [
          {
            _id: 'v1',
            gymDay: '2026-12-18',
            checkedInAt: '2026-12-18T00:15:00.000Z',
            planName: 'Monthly Standard',
            member: { _id: 'm1', name: 'Alex Active', email: 'alex@demo.gym' },
          },
        ],
      },
    });

    render(<CheckIn />);

    expect(await screen.findByText('Alex Active')).toBeInTheDocument();
    expect(screen.getByText('alex@demo.gym')).toBeInTheDocument();
    expect(screen.getByText('Monthly Standard')).toBeInTheDocument();
  });

  it('submits a member email, displays the green admission alert, clears input, and refreshes the table', async () => {
    axiosInstance.get
      .mockResolvedValueOnce({ data: { gymDay: '2026-12-18', count: 0, checkIns: [] } })
      .mockResolvedValueOnce({
        data: {
          gymDay: '2026-12-18',
          count: 1,
          checkIns: [
            {
              _id: 'v1',
              gymDay: '2026-12-18',
              checkedInAt: '2026-12-18T00:20:00.000Z',
              planName: 'Monthly Standard',
              member: { _id: 'm1', name: 'Alex Active', email: 'alex@demo.gym' },
            },
          ],
        },
      });
    axiosInstance.post.mockResolvedValueOnce({
      data: { message: 'Alex Active is checked in (Monthly Standard).' },
    });

    render(<CheckIn />);
    await screen.findByText('No one has checked in yet today');

    const input = screen.getByLabelText("Member's email");
    fireEvent.change(input, { target: { value: 'alex@demo.gym' } });
    fireEvent.click(screen.getByRole('button', { name: /check in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Alex Active is checked in (Monthly Standard).');
    expect(axiosInstance.post).toHaveBeenCalledWith('/api/checkins', { email: 'alex@demo.gym' });
    await waitFor(() => expect(screen.getByText('Alex Active')).toBeInTheDocument());
    expect(input).toHaveValue('');
  });

  it('shows the server refusal message in an alert on 403 or 409 without clearing the email', async () => {
    axiosInstance.get.mockResolvedValueOnce({ data: { gymDay: '2026-12-18', count: 0, checkIns: [] } });
    axiosInstance.post.mockRejectedValueOnce({
      response: { status: 409, data: { message: 'Alex Active is already checked in today', code: 'ALREADY_CHECKED_IN' } },
    });

    render(<CheckIn />);
    await screen.findByText('No one has checked in yet today');

    const input = screen.getByLabelText("Member's email");
    fireEvent.change(input, { target: { value: 'alex@demo.gym' } });
    fireEvent.click(screen.getByRole('button', { name: /check in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Alex Active is already checked in today');
    expect(input).toHaveValue('alex@demo.gym');

    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("displays an error alert when loading today's check-ins fails", async () => {
    axiosInstance.get.mockRejectedValueOnce(new Error('Network error'));

    render(<CheckIn />);

    expect(await screen.findByRole('alert')).toHaveTextContent("Could not load today's check-ins.");
  });
});
