import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import client from '../../api/client';
import './BusinessWorkspace.css';

export default function BusinessJobInterests() {
  const navigate = useNavigate();
  const { jobId } = useParams();

  const [job, setJob] = useState(null);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [startingId, setStartingId] = useState(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const limit = 10;

  useEffect(() => {
    if (localStorage.getItem('role') !== 'business') {
      navigate('/');
      return;
    }

  }, [navigate]);

  useEffect(() => {
    loadJob();
  }, [jobId]);

  useEffect(() => {
    loadInterests();
  }, [jobId, page]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / limit)), [total]);
  async function loadJob() {
    try {
      const res = await client.get(`/jobs/${jobId}`);
      setJob(res.data);

    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load job.');
    }
  }

  async function loadInterests() {
    setLoading(true);
    setError('');

    try {
      const res = await client.get(`/jobs/${jobId}/interests`, { params: { page, limit } });
      setResults(res.data.results || []);
      setTotal(res.data.count || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load job interests.');
    } finally {
      setLoading(false);
    }
  }

  async function startNegotiation(interestId) {
    setStartingId(interestId);

    setActionError('');

    try {
      await client.post('/negotiations', { interest_id: interestId });
      navigate('/negotiation');
    } catch (err) {
      setActionError(err.response?.data?.error || 'Failed to start negotiation.');
    } finally {
      setStartingId(null);
    }
  }

//   ChatGPT was used to help create the general stucture of the page
  return (
    <div className="business-shell">
      <div className="business-topbar">
        <div className="business-title-block">
          <h1>Interested Users</h1>
          <p>See who has interest in this job and start negotiation.</p>
        </div>

        <div className="business-actions">
          <Link className="business-link-btn" to={`/business/jobs/${jobId}`}>Back to Job</Link>
          <Link className="business-btn-secondary" to={`/business/jobs/${jobId}/candidates`}>
            Browse Candidates
          </Link>
        </div>
      </div>

      {job && (
        <div className="business-card">
          <div className="business-meta">
            <span><strong>Job #{job.id}</strong></span>
            <span>{job.position_type?.name}</span>
            <span>
              {new Date(job.start_time).toLocaleString()} - {new Date(job.end_time).toLocaleString()}
            </span>
          </div>

          <div className="business-status-row">
            <span className={`business-badge ${job.status}`}>{job.status}</span>
          </div>
        </div>
      )}

      {actionError && <div className="business-error">{actionError}</div>}
      {error && <div className="business-error">{error}</div>}

      {loading ? (
        <div className="business-card">Loading...</div>
      ) : results.length === 0 ? (
        <div className="business-card business-empty">No interested users.</div>
      ) : (
        <div className="business-list">
          {results.map((row) => (
            <div className="business-list-item" key={row.interest_id}>
              <div>
                <h3>{row.user?.first_name} {row.user?.last_name}</h3>

                <div className="business-status-row">
                  <span className={`business-badge ${row.mutual ? 'mutual' : 'not-mutual'}`}>
                    {row.mutual ? 'Mutual interest reached' : 'Waiting for both sides'}
                  </span>
                </div>
              </div>

              <div className="business-side-actions">
                <Link className="business-link-btn" to={`/business/jobs/${jobId}/candidates/${row.id}`}>
                  Candidate Details
                </Link>

                <button
                  className="business-btn"
                  disabled={!row.mutual || startingId === row.interest_id}
                  onClick={() => startNegotiation(row.interest_id)}
                >
                  {startingId === row.interest_id ? 'Starting...' : 'Start Negotiation'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="business-pagination">
        <button
          className="business-btn-secondary"
          disabled={page === 1}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>

        <span>Page {page} of {totalPages}</span>

        <button
          className="business-btn-secondary"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}