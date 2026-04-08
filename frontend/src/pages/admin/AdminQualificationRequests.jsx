import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './AdminQualificationRequests.css';

const ATTENTION_STATUSES = new Set(['submitted', 'revised']);

export default function AdminQualificationRequests() {
  const navigate = useNavigate();

  const [requests, setRequests] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [busyById, setBusyById] = useState({});

  const limit = 10;

  useEffect(() => {
    const role = localStorage.getItem('role');
    if (role !== 'administrator') {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadRequests() {
      setLoading(true);
      setError('');

      try {
        const params = { page: 1, limit: 1000 };
        if (keyword) params.keyword = keyword;

        const response = await client.get('/qualifications', { params });
        if (cancelled) return;

        const allResults = response.data.results || [];
        const filtered = allResults.filter((q) => ATTENTION_STATUSES.has(q.status));

        setRequests(filtered);
        setTotal(filtered.length || 0);
      } catch (err) {
        if (cancelled) return;

        if (err.response?.status === 403) {
          navigate('/');
          return;
        }

        setError('Failed to load qualification requests.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadRequests();

    return () => {
      cancelled = true;
    };
  }, [keyword, navigate]);

  const pagedRequests = useMemo(() => {
    const start = (page - 1) * limit;
    return requests.slice(start, start + limit);
  }, [requests, page]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(total / limit);
    return pages > 0 ? pages : 1;
  }, [total]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setKeyword(input.trim());
  }

  async function updateStatus(requestId, status) {
    setActionError('');
    setBusyById((prev) => ({ ...prev, [requestId]: true }));

    try {
      await client.patch(`/qualifications/${requestId}`, { status });

      setRequests((prev) => prev.filter((r) => r.id !== requestId));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch {
      setActionError('Could not update qualification status.');
    } finally {
      setBusyById((prev) => ({ ...prev, [requestId]: false }));
    }
  }

  return (
    <div className="admin-qual-page">
      <div className="admin-qual-header">
        <h1>Review Qualification Requests</h1>
      </div>

      <div className="admin-qual-search">
        <form className="admin-qual-form" onSubmit={handleSearchSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by user name, email, phone..."
          />
          <button type="submit">Search</button>
        </form>
      </div>

      {loading && <div className="admin-qual-status">Loading...</div>}
      {!loading && error && <div className="admin-qual-status admin-qual-error">{error}</div>}
      {!loading && !error && actionError && (
        <div className="admin-qual-status admin-qual-error">{actionError}</div>
      )}

      {!loading && !error && requests.length === 0 && (
        <div className="admin-qual-status">No qualification requests requiring attention.</div>
      )}

      {!loading && !error && pagedRequests.length > 0 && (
        <div className="admin-qual-grid">
          {pagedRequests.map((request) => {
            const isBusy = Boolean(busyById[request.id]);

            return (
              <div className="admin-qual-card" key={request.id}>
                <div className="admin-qual-main">
                  <div className="admin-qual-avatar">
                    {request.user.first_name?.[0]?.toUpperCase() || 'U'}
                  </div>

                  <div className="admin-qual-info">
                    <h3>
                      {request.user.first_name} {request.user.last_name}
                    </h3>
                    <p>Position Type: {request.position_type.name}</p>
                    <p>Request ID: {request.id}</p>
                  </div>
                </div>

                <div className="admin-qual-meta">
                  <span className={`badge ${request.status === 'submitted' ? 'badge-submitted' : 'badge-revised'}`}>
                    {request.status.charAt(0).toUpperCase() + request.status.slice(1)}
                  </span>
                </div>

                <div className="admin-qual-actions">
                  <button
                    type="button"
                    className="qual-btn approve"
                    disabled={isBusy}
                    onClick={() => updateStatus(request.id, 'approved')}
                  >
                    {isBusy ? 'Saving...' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    className="qual-btn reject"
                    disabled={isBusy}
                    onClick={() => updateStatus(request.id, 'rejected')}
                  >
                    {isBusy ? 'Saving...' : 'Reject'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && !error && total > 0 && (
        <div className="admin-qual-pagination">
          <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1}>
            Prev
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
