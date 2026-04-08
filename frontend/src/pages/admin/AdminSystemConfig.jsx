import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './AdminSystemConfig.css';

const SETTINGS = [
  {
    key: 'resetCooldown',
    title: 'Reset Cooldown',
    endpoint: '/system/reset-cooldown',
    payloadKey: 'reset_cooldown',
    responseKey: 'reset_cooldown',
    min: 0,
    unit: 'seconds',
    helper: 'The cooldown between making password reset requests. Must be greater than or equal to 0.',
  },
  {
    key: 'negotiationWindow',
    title: 'Negotiation Window',
    endpoint: '/system/negotiation-window',
    payloadKey: 'negotiation_window',
    responseKey: 'negotiation_window',
    min: 1,
    unit: 'seconds',
    helper: 'The exclusive negotiation window for each negotiation. Must be greater than 0.',
  },
  {
    key: 'jobStartWindow',
    title: 'Job Start Window',
    endpoint: '/system/job-start-window',
    payloadKey: 'job_start_window',
    responseKey: 'job_start_window',
    min: 1,
    unit: 'hours',
    helper: 'The limit for how far ahead a business can set the job start time for a posting. Must be greater than 0.',
  },
  {
    key: 'availabilityTimeout',
    title: 'Availability Timeout',
    endpoint: '/system/availability-timeout',
    payloadKey: 'availability_timeout',
    responseKey: 'availability_timeout',
    min: 1,
    unit: 'seconds',
    helper: 'The amount of time inactive before a regular user is considered unavailable. Must be greater than 0.',
  },
];

export default function AdminSystemConfig() {
  const navigate = useNavigate();

  const [values, setValues] = useState({
    resetCooldown: '',
    negotiationWindow: '',
    jobStartWindow: '',
    availabilityTimeout: '',
  });
  const [busyByKey, setBusyByKey] = useState({});
  const [loadingValues, setLoadingValues] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const role = localStorage.getItem('role');
    if (role !== 'administrator') {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadCurrentValues() {
      setLoadingValues(true);
      setError('');

      try {
        const [resetRes, negotiationRes, jobStartRes, availabilityRes] = await Promise.all([
          client.get('/system/reset-cooldown'),
          client.get('/system/negotiation-window'),
          client.get('/system/job-start-window'),
          client.get('/system/availability-timeout'),
        ]);

        if (cancelled) return;

        setValues({
          resetCooldown: String(resetRes.data?.reset_cooldown ?? ''),
          negotiationWindow: String(negotiationRes.data?.negotiation_window ?? ''),
          jobStartWindow: String(jobStartRes.data?.job_start_window ?? ''),
          availabilityTimeout: String(availabilityRes.data?.availability_timeout ?? ''),
        });
      } catch (err) {
        if (cancelled) return;

        if (err.response?.status === 403) {
          navigate('/');
          return;
        }

        setError('Failed to load current system configuration values.');
      } finally {
        if (!cancelled) {
          setLoadingValues(false);
        }
      }
    }

    loadCurrentValues();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  function updateValue(key, value) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(setting, event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const raw = values[setting.key].trim();
    if (!raw) {
      setError(`${setting.title} is required.`);
      return;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      setError(`${setting.title} must be an integer.`);
      return;
    }

    if (parsed < setting.min) {
      const minText = setting.min === 0 ? '0 or more' : 'greater than 0';
      setError(`${setting.title} must be ${minText}.`);
      return;
    }

    setBusyByKey((prev) => ({ ...prev, [setting.key]: true }));

    try {
      const response = await client.patch(setting.endpoint, {
        [setting.payloadKey]: parsed,
      });

      const serverValue = response.data?.[setting.responseKey];
      if (typeof serverValue === 'number') {
        updateValue(setting.key, String(serverValue));
      }

      setSuccess(`${setting.title} updated successfully.`);
    } catch (err) {
      if (err.response?.status === 403) {
        navigate('/');
        return;
      }

      const backendError = err.response?.data?.error;
      setError(backendError || `Could not update ${setting.title.toLowerCase()}.`);
    } finally {
      setBusyByKey((prev) => ({ ...prev, [setting.key]: false }));
    }
  }

  return (
    <div className="admin-system-page">
      <div className="admin-system-header">
        <h1>System Settings</h1>
      </div>

      {error && <div className="admin-system-status admin-system-error">{error}</div>}
      {success && !error && <div className="admin-system-status admin-system-success">{success}</div>}
      {loadingValues && <div className="admin-system-status">Loading current values...</div>}

      <div className="admin-system-grid">
        {SETTINGS.map((setting) => {
          const isBusy = Boolean(busyByKey[setting.key]);

          return (
            <form
              key={setting.key}
              className="admin-system-card"
              onSubmit={(event) => handleSubmit(setting, event)}
            >
              <h2>{setting.title}</h2>
              <p className="admin-system-helper">{setting.helper}</p>

              <label>
                Value ({setting.unit})
                <input
                  type="number"
                  step="1"
                  min={setting.min}
                  value={values[setting.key]}
                  onChange={(event) => updateValue(setting.key, event.target.value)}
                  placeholder={`Enter value in ${setting.unit}`}
                  disabled={loadingValues}
                  required
                />
              </label>

              <button type="submit" disabled={isBusy || loadingValues}>
                {isBusy ? 'Saving...' : 'Save'}
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
