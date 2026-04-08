import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../../api/client';
import './ActivateAccount.css';

export default function ActivateAccount() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const email = searchParams.get('email') || '';

  const [status, setStatus] = useState('pending');
  const [message, setMessage] = useState('Activating your account...');

  const canActivate = useMemo(() => token && email, [token, email]);

  
  useEffect(() => {
    let active = true;

    async function activate() {
      if (!canActivate) {
        if (!active) return;
        setStatus('error');
        setMessage('Activation link missing required information.');
        return;
      }

      try {
        await client.post(`/auth/resets/${encodeURIComponent(token)}`, { email });
        if (!active) return;
        setStatus('success');
        setMessage('Your account is now active. You can proceed to login.');
      } catch (error) {
        if (!active) return;
        const apiMessage = error?.response?.data?.error;
        setStatus('error');
        setMessage(apiMessage || 'Could not activate account. Please request a new activation link.');
      }
    }

    activate();

    return () => {
      active = false;
    };
  }, [canActivate, token, email]);

  return (
    <main className="activate-page">
      <section className="activate-card">
        <h1>Activate Account</h1>

        {status === 'pending' && <p className="pending">{message}</p>}
        {status === 'success' && <p className="success">{message}</p>}
        {status === 'error' && <p className="error">{message}</p>}

        {status === 'success' && (
          <Link className="action-link" to="/login">
            Go to login
          </Link>
        )}

        {status === 'error' && (
          <Link className="action-link" to="/register">
            Back to registration
          </Link>
        )}
      </section>
    </main>
  );
}
