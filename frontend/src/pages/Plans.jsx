import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axiosInstance, { errorMessage } from '../axiosConfig';
import { Page, Alert, EmptyState, Button, Field, formatPrice } from '../components/ui';

// Today's date (YYYY-MM-DD) in the browser's own time zone, not UTC.
const today = () => new Date().toLocaleDateString('en-CA');

// Member workflow, step 1–2: browse active plans and request one.
const Plans = () => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [startDate, setStartDate] = useState(today());
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [priceTypes, setPriceTypes] = useState([]);
  const [priceType, setPriceType] = useState('standard');
  const [cardNumber, setCardNumber] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [quote, setQuote] = useState(null);
  const [promoError, setPromoError] = useState('');

  useEffect(() => {
    axiosInstance
      .get('/api/plans')
      .then(({ data }) => setPlans(data))
      .catch((err) => setError(errorMessage(err, 'Could not load plans.')))
      .finally(() => setLoading(false));
    axiosInstance.get('/api/plans/price-types').then(({ data }) => setPriceTypes(data)).catch(() => {});
  }, []);

  // ask server for price every time choice change (FR-10)
  useEffect(() => {
    if (!selected) return;
    axiosInstance
      .get(`/api/plans/${selected._id}/quote`, { params: { priceType, promoCode: promoCode || undefined } })
      .then(({ data }) => setQuote(data))
      .catch((err) => {
        setPromoError(errorMessage(err));
        setPromoCode('');
      });
  }, [selected, priceType, promoCode]);

  const changePriceType = (value) => {
    setPriceType(value);
    setPromoInput('');
    setPromoCode('');
    setPromoError('');
  };

  const applyPromo = () => {
    setPromoError('');
    setPromoCode(promoInput.trim());
  };

  const removePromo = () => {
    setPromoInput('');
    setPromoCode('');
    setPromoError('');
  };

  const isConcession = priceType !== 'standard';
  const typeLabel = (priceTypes.find((t) => t.key === priceType) || {}).label || priceType;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!startDate) return setError('Please choose a start date.');
    if (startDate < today()) return setError('Start date cannot be in the past.');
    try {
      await axiosInstance.post('/api/memberships', { planId: selected._id, startDate, priceType, promoCode, cardNumber });
      setSuccess(`Request sent for ${selected.name}. Staff will review it shortly.`);
      setSelected(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Page title="Membership plans" subtitle="Choose a plan and pick when you'd like to start.">
      <Alert type="error" onClose={() => setError('')}>{error}</Alert>
      <Alert type="success" onClose={() => setSuccess('')}>
        {success && (
          <>
            {success} <Link to="/my-memberships" className="underline font-semibold">View my memberships</Link>
          </>
        )}
      </Alert>

      {loading && <p>Loading plans…</p>}
      {!loading && plans.length === 0 && (
        <EmptyState title="No plans available yet" message="The gym hasn't published any plans. Please check back soon." />
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <div key={p._id} className="bg-white shadow rounded p-5 flex flex-col">
            <h2 className="text-lg font-bold">{p.name}</h2>
            <p className="text-3xl font-bold text-indigo-700 my-2">{formatPrice(p.price)}</p>
            <p className="text-sm text-gray-500">{p.durationMonths} month{p.durationMonths > 1 ? 's' : ''}</p>
            <p className="text-gray-700 my-3 flex-1">{p.description}</p>
            <Button onClick={() => { setSelected(p); setQuote(null); setError(''); setSuccess(''); }}>Join this plan</Button>
          </div>
        ))}
      </div>

      {selected && (
        <form onSubmit={submit} className="bg-white shadow-lg rounded p-6 mt-6 max-w-md border-t-4 border-indigo-600">
          <h2 className="text-xl font-bold mb-2">Join {selected.name}</h2>
          <p className="text-gray-600 mb-4">
            {formatPrice(selected.price)} for {selected.durationMonths} month(s). Payment is taken at the front desk once approved.
          </p>
          <Field label="Start date" type="date" min={today()} value={startDate} onChange={(e) => setStartDate(e.target.value)} />

          <label className="block mb-4">
            <span className="block text-sm font-medium text-gray-700 mb-1">Price type</span>
            <select value={priceType} onChange={(e) => changePriceType(e.target.value)} className="w-full p-2 border rounded border-gray-300">
              {priceTypes.map((t) => (
                <option key={t.key} value={t.key}>{t.label}</option>
              ))}
            </select>
          </label>

          {isConcession && (
            <Field
              label={priceType === 'student' ? 'Student number' : 'Seniors Card number'}
              placeholder={priceType === 'student' ? 'n12345678' : '7 or 8 digits'}
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
            />
          )}

          <span className="block text-sm font-medium text-gray-700 mb-1">Promo code</span>
          <div className="flex gap-2">
            <input
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              disabled={isConcession || !!promoCode}
              placeholder={isConcession ? 'Only for Standard price' : 'e.g. WELCOME10'}
              className="flex-1 p-2 border rounded border-gray-300 disabled:bg-gray-100"
            />
            {promoCode ? (
              <Button type="button" variant="secondary" onClick={removePromo}>Remove</Button>
            ) : (
              <Button type="button" variant="secondary" onClick={applyPromo} disabled={isConcession || !promoInput.trim()}>Apply</Button>
            )}
          </div>
          {promoError && <p className="text-sm text-red-600 mt-1">{promoError}</p>}

          {quote && (
            <div className="border rounded p-3 my-4 text-sm">
              <div className="flex justify-between"><span>Plan price</span><span>{formatPrice(quote.basePrice)}</span></div>
              {quote.finalPrice < quote.basePrice && (
                <div className="flex justify-between text-green-700">
                  <span>{quote.promoCode ? `Promo ${quote.promoCode}` : typeLabel}</span>
                  <span>-{formatPrice(quote.basePrice - quote.finalPrice)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold border-t mt-2 pt-2"><span>You pay</span><span>{formatPrice(quote.finalPrice)}</span></div>
            </div>
          )}

          <div className="flex gap-2">
            <Button type="submit">Send request</Button>
            <Button type="button" variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </Page>
  );
};

export default Plans;
