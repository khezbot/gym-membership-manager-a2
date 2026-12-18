import { useEffect, useState, useCallback } from 'react';
import axiosInstance, { errorMessage } from '../../axiosConfig';
import { Page, Alert, EmptyState, Button, Field } from '../../components/ui';

const formatTime = (d) => new Date(d).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

// FR-12: the front desk checks a member in by email and sees today's visits.
const CheckIn = () => {
  const [email, setEmail] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [today, setToday] = useState({ checkIns: [] });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(() => {
    axiosInstance
      .get('/api/checkins/summary')
      .then(({ data }) => setSummary(data))
      .catch(() => {});
  }, []);

  const load = useCallback((targetDate = dateFilter) => {
    setLoading(true);
    loadSummary();
    axiosInstance
      .get('/api/checkins', { params: targetDate ? { date: targetDate } : {} })
      .then(({ data }) => setToday(data))
      .catch((err) => setMsg({ type: 'error', text: errorMessage(err, 'Could not load check-ins.') }))
      .finally(() => setLoading(false));
  }, [dateFilter, loadSummary]);

  useEffect(() => {
    load(dateFilter);
  }, [load, dateFilter]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await axiosInstance.post('/api/checkins', { email });
      setMsg({ type: 'success', text: data.message });
      setEmail('');
      if (dateFilter) {
        setDateFilter('');
      } else {
        load('');
      }
    } catch (err) {
      // 400, 403, 404 or 409: the server says exactly why the member can't come in.
      setMsg({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Front-desk check-in" subtitle="Members with a membership that is active today can come in, once a day.">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="bg-white shadow rounded p-3">
            <div className="text-xs uppercase tracking-wide text-gray-500">Checked in today</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">{summary.checkedInToday}</div>
            <div className="text-xs text-gray-500">{summary.attendanceRate}% of active</div>
          </div>
          <div className="bg-white shadow rounded p-3">
            <div className="text-xs uppercase tracking-wide text-gray-500">Active memberships</div>
            <div className="text-2xl font-bold text-green-700 mt-1">{summary.activeMemberships}</div>
          </div>
          <div className="bg-white shadow rounded p-3">
            <div className="text-xs uppercase tracking-wide text-gray-500">Pending requests</div>
            <div className="text-2xl font-bold text-yellow-700 mt-1">{summary.pendingRequests}</div>
          </div>
          <div className="bg-white shadow rounded p-3">
            <div className="text-xs uppercase tracking-wide text-gray-500">Expired memberships</div>
            <div className="text-2xl font-bold text-orange-700 mt-1">{summary.expiredMemberships}</div>
          </div>
        </div>
      )}
      <Alert type={msg.type || 'info'} onClose={() => setMsg({ type: '', text: '' })}>{msg.text}</Alert>
      <form onSubmit={submit} className="bg-white shadow rounded p-4 mb-6 flex gap-3 items-end">
        <div className="flex-1">
          <Field label="Member's email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@demo.gym" />
        </div>
        <Button type="submit" disabled={busy || !email.trim()} className="mb-4">
          {busy ? 'Checking…' : 'Check in'}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 className="text-lg font-bold">
          {dateFilter ? `Checked in on ${today.gymDay || dateFilter}` : `Checked in today${today.gymDay ? ` (${today.gymDay})` : ''}`}
          {!loading && ` · ${today.checkIns.length}`}
        </h2>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="checkin-date" className="text-gray-600">Date:</label>
          <input
            id="checkin-date"
            type="date"
            value={dateFilter || today.gymDay || ''}
            onChange={(e) => setDateFilter(e.target.value)}
            className="border rounded px-2 py-1 bg-white"
          />
          {dateFilter && (
            <Button variant="secondary" onClick={() => setDateFilter('')}>Today</Button>
          )}
        </div>
      </div>
      {loading && <p>Loading…</p>}
      {!loading && today.checkIns.length === 0 && (
        <EmptyState
          title={dateFilter ? `No check-ins recorded on ${today.gymDay || dateFilter}` : 'No one has checked in yet today'}
          message="Check-ins appear here as members arrive."
        />
      )}
      {today.checkIns.length > 0 && (
        <table className="w-full bg-white shadow rounded text-left">
          <thead className="bg-gray-100 text-sm">
            <tr>
              <th className="p-2">Time</th>
              <th className="p-2">Member</th>
              <th className="p-2">Email</th>
              <th className="p-2">Plan</th>
            </tr>
          </thead>
          <tbody>
            {today.checkIns.map((c) => (
              <tr key={c._id} className="border-t">
                <td className="p-2">{formatTime(c.checkedInAt)}</td>
                <td className="p-2">{c.member ? c.member.name : '—'}</td>
                <td className="p-2">{c.member ? c.member.email : '—'}</td>
                <td className="p-2">{c.planName || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
};

export default CheckIn;
