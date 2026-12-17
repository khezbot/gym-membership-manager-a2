import { useEffect, useState } from 'react';
import axiosInstance, { errorMessage } from '../axiosConfig';
import { Page, Alert, EmptyState } from '../components/ui';

const formatVisit = (d) =>
  new Date(d).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// FR-12: a member sees their own visits, newest first.
const MyVisits = () => {
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    axiosInstance
      .get('/api/checkins/mine')
      .then(({ data }) => setVisits(data))
      .catch((err) => setError(errorMessage(err, 'Could not load your visits.')))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Page title="My visits" subtitle="Every time the front desk checks you in.">
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      {loading && <p>Loading…</p>}
      {!loading && !error && visits.length === 0 && (
        <EmptyState title="No visits yet" message="Your visits appear here after the front desk checks you in." />
      )}
      {!loading && visits.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div className="bg-white shadow rounded p-4">
            <div className="text-xs uppercase tracking-wide text-gray-500">Total gym visits</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">{visits.length}</div>
          </div>
          <div className="bg-white shadow rounded p-4">
            <div className="text-xs uppercase tracking-wide text-gray-500">Latest visit</div>
            <div className="text-sm font-semibold text-gray-900 mt-1">{formatVisit(visits[0].checkedInAt)}</div>
            {visits[0].planName && <div className="text-xs text-gray-600">{visits[0].planName}</div>}
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {visits.map((v) => (
          <li key={v._id} className="bg-white shadow rounded p-3 flex justify-between">
            <span className="font-semibold">{formatVisit(v.checkedInAt)}</span>
            <span className="text-gray-600">{v.planName || ''}</span>
          </li>
        ))}
      </ul>
    </Page>
  );
};

export default MyVisits;
