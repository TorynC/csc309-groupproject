import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../../api/client';
import './Register.css';

const USER = 'user';
const BUSINESS = 'business';

function normalizeType(rawType) {
  return rawType === BUSINESS ? BUSINESS : USER;
}

export default function Register() {
  const [searchParams] = useSearchParams();
  const initialType = normalizeType(searchParams.get('type'));

  const [accountType, setAccountType] = useState(initialType);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null);

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    birthday: '',
    business_name: '',
    owner_name: '',
    email: '',
    password: '',
    phone_number: '',
    postal_address: '',
    lat: '',
    lon: '',
  });

  const activationLink = useMemo(() => {
    if (!success?.resetToken || !success?.email) return '';

    const params = new URLSearchParams({
      token: success.resetToken,
      email: success.email,
    });

    return `${window.location.origin}/activate?${params.toString()}`;
  }, [success]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess(null);
    setLoading(true);

    try {
      if (accountType === USER) {
        const payload = {
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          email: form.email.trim(),
          password: form.password,
        };

        if (form.phone_number.trim()) payload.phone_number = form.phone_number.trim();
        if (form.postal_address.trim()) payload.postal_address = form.postal_address.trim();
        if (form.birthday) payload.birthday = form.birthday;

        const response = await client.post('/users', payload);
        setSuccess(response.data);
      } else {
        const lat = parseInt(form.lat);
        const lon = parseInt(form.lon);
        const payload = {
          business_name: form.business_name.trim(),
          owner_name: form.owner_name.trim(),
          email: form.email.trim(),
          password: form.password,
          phone_number: form.phone_number.trim(),
          postal_address: form.postal_address.trim(),
          location: {
            lat, lon
          },
        };

        const response = await client.post('/businesses', payload);
        setSuccess(response.data);
      }
    } catch (requestError) {
      const message = requestError?.response?.data?.error || 'Registration failed. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <main className="register-page">
        <section className="register-panel success-panel">
          <h1>Account created</h1>
          <p>
            Your account <strong>{success.email}</strong> was created successfully. Activate it to log in.
          </p>
          <a className="activation-link" href={activationLink}>
            Click here to activate your account
          </a>
          <p className="meta">
            This link expires on {new Date(success.expiresAt).toLocaleString()}.
          </p>
          <Link className="back-link" to="/">
            Return to home
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="register-page">
      <section className="register-panel">
        <h1>Create your account</h1>

        <div className="type-switch" role="tablist" aria-label="Account type">
          <button
            type="button"
            className={accountType === USER ? 'active' : ''}
            onClick={() => setAccountType(USER)}
          >
            Regular User
          </button>
          <button
            type="button"
            className={accountType === BUSINESS ? 'active' : ''}
            onClick={() => setAccountType(BUSINESS)}
          >
            Business
          </button>
        </div>

        <form className="register-form" onSubmit={handleSubmit}>
          {accountType === USER && (
            <>
              <label>
                First Name
                <input name="first_name" value={form.first_name} onChange={updateField} required />
              </label>
              <label>
                Last Name
                <input name="last_name" value={form.last_name} onChange={updateField} required />
              </label>
            </>
          )}

          {accountType === BUSINESS && (
            <>
              <label>
                Business Name
                <input name="business_name" value={form.business_name} onChange={updateField} required />
              </label>
              <label>
                Owner Name
                <input name="owner_name" value={form.owner_name} onChange={updateField} required />
              </label>
            </>
          )}

          <label>
            Email
            <input name="email" type="email" value={form.email} onChange={updateField} required />
          </label>

          <label>
            Password
            <input name="password" type="password" value={form.password} onChange={updateField} required />
          </label>

          <label>
            Phone Number {accountType === USER ? '(optional)' : ''}
            <input
              name="phone_number"
              value={form.phone_number}
              onChange={updateField}
              required={accountType === BUSINESS}
            />
          </label>

          <label>
            Postal Address {accountType === USER ? '(optional)' : ''}
            <input
              name="postal_address"
              value={form.postal_address}
              onChange={updateField}
              required={accountType === BUSINESS}
            />
          </label>

          {accountType === USER && (              
            <label>
                Birthday (optional)
                <input name="birthday" type="date" value={form.birthday} onChange={updateField} />
              </label>
            )}

          {accountType === BUSINESS && (
            <div className="coord-grid">
              <label>
                Latitude
                <input name="lat" type="number" step="any" value={form.lat} onChange={updateField} required />
              </label>
              <label>
                Longitude
                <input name="lon" type="number" step="any" value={form.lon} onChange={updateField} required />
              </label>
            </div>
          )}

          {error && <p className="error-text">{error}</p>}

          <button type="submit" className="submit-btn" disabled={loading}>
            {loading ? 'Creating account...' : 'Register'}
          </button>
        </form>
      </section>
    </main>
  );
}
