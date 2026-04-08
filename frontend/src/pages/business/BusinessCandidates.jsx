import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import client from '../../api/client';
import './BusinessWorkspace.css';

export default function BusinessCandidates() {
  const { jobId } = useParams();
  const navigate = useNavigate();

  const [job, setJob] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [actionError, setActionError] = useState('');
  const [busyUserId, setBusyUserId] = useState(null);
  const [error, setError] = useState('');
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
    loadCandidates();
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

  async function loadCandidates() {
    setLoading(true);
    setError('');

    try {
      const res = await client.get(`/jobs/${jobId}/candidates`, { params: { page, limit } });
      setCandidates(res.data.results || []);
      setTotal(res.data.count || 0);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load candidates.');
    } finally {
      setLoading(false);
    }
  }

  async function setInvitation(userId, interested) {
    setBusyUserId(userId);
    setActionError('');

    try {
      await client.patch(`/jobs/${jobId}/candidates/${userId}/interested`, { interested });

      setCandidates((prev) =>
        prev.map((candidate) =>
          candidate.id === userId ? { ...candidate, invited: interested } : candidate
        )
      );
      
    } catch (err) {
      setActionError(err.response?.data?.error || 'Failed to update invitation.');
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="business-shell">
      <div className="business-topbar">
        <div className="business-title-block">
          <h1>Discoverable Candidates</h1>
          <p>Invite available, qualified workers for this job.</p>
        </div>

        <div className="business-actions">
          <Link className="business-link-btn" to={`/business/jobs/${jobId}`}>Back to Job</Link>
          <Link className="business-btn-secondary" to={`/business/jobs/${jobId}/interests`}>
            View Interested Users
          </Link>
        </div>
      </div>

      {job && (
        <div className="business-card">
          <div className="business-meta">
            <span><strong>Job #{job.id}</strong></span>
            <span>{job.position_type?.name}</span>
            <span>{job.business?.business_name}</span>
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
      ) : candidates.length === 0 ? (
        <div className="business-card business-empty">No discoverable candidates found.</div>
      ) : (
        <div className="business-list">
          {candidates.map((candidate) => (
            <div className="business-list-item" key={candidate.id}>
              <div>
                <h3>{candidate.first_name} {candidate.last_name}</h3>

                <div className="business-status-row">
                  <span className={`business-badge ${candidate.invited ? 'invited' : 'pending'}`}>
                    {candidate.invited ? 'Already invited' : 'Not invited yet'}
                  </span>
                </div>
              </div>

              <div className="business-side-actions">
                <Link className="business-link-btn" to={`/business/jobs/${jobId}/candidates/${candidate.id}`}>
                  View Details
                </Link>

                {candidate.invited ? (
                  <button
                    className="business-btn-secondary"
                    disabled={busyUserId === candidate.id}
                    onClick={() => setInvitation(candidate.id, false)}
                  >
                    {busyUserId === candidate.id ? 'Updating...' : 'Withdraw Invite'}
                  </button>
                ) : (
                  <button
                    className="business-btn"
                    disabled={busyUserId === candidate.id || job?.status !== 'open'}
                    onClick={() => setInvitation(candidate.id, true)}
                  >
                    {busyUserId === candidate.id ? 'Inviting...' : 'Invite Candidate'}
                  </button>
                )}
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