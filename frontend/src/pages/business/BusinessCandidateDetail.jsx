import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import client from '../../api/client';
import './BusinessWorkspace.css';

export default function BusinessCandidateDetail() {
  const navigate = useNavigate();
  const { jobId, userId } = useParams();
  const baseUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

  const [data, setData] = useState(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (localStorage.getItem('role') !== 'business') {
      navigate('/');
      return;
    }

    loadCandidate();

  }, [jobId, userId, navigate]);

  async function loadCandidate() {
    setLoading(true);
    setError('');

    try {
      const res = await client.get(`/jobs/${jobId}/candidates/${userId}`);
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load candidate details.');
    } finally {
      setLoading(false);
    }
  }

  async function inviteCandidate() {
    setInviteBusy(true);
    setInviteMessage('');

    try {
      await client.patch(`/jobs/${jobId}/candidates/${userId}/interested`, { interested: true });
      setInviteMessage('Invitation sent to this candidate.');
    } catch (err) {
      setInviteMessage(err.response?.data?.error || 'Failed to invite candidate.');
    } finally {
      setInviteBusy(false);
    }
  }

  if (loading) return <div className="business-shell">Loading...</div>;
  if (error) return <div className="business-shell"><div className="business-error">{error}</div></div>;

  const user = data.user;
  const qualification = user.qualification;
  const job = data.job;

  return (
    <div className="business-shell">
      <div className="business-topbar">
        <div className="business-title-block">
          <h1>Candidate Details</h1>
        </div>

        <div className="business-actions">
          <Link className="business-link-btn" to={`/business/jobs/${jobId}/candidates`}>
            Back to Candidates
          </Link>
          <Link className="business-btn-secondary" to={`/business/jobs/${jobId}/interests`}>
            Interested Users
          </Link>
          <button className="business-btn" disabled={inviteBusy || job.status !== 'open'} onClick={inviteCandidate}>
            {inviteBusy ? 'Inviting...' : 'Invite Candidate'}
          </button>
        </div>
      </div>

      {inviteMessage && (
        <div className={inviteMessage.toLowerCase().includes('failed') ? 'business-error' : 'business-success'}>
          {inviteMessage}
        </div>
      )}

      <div className="business-card">
        <div className="business-avatar-wrap">
          <div className="business-avatar-upload" style={{ cursor: 'default' }}>
            {user.avatar ? (
              <img src={`${baseUrl}${user.avatar}`} alt={`${user.first_name} ${user.last_name}`} />
            ) : (
              <span>{user.first_name?.[0] || '?'}</span>
            )}
          </div>

          <div>
            <h2 style={{ margin: 0 }}>{user.first_name} {user.last_name}</h2>
            <div style={{ color: '#6b7280', marginTop: 6 }}>{job.position_type?.name}</div>

            {(user.email || user.phone_number) && (
              <div className="business-file-links">
                {user.email && <span>{user.email}</span>}
                {user.phone_number && <span>{user.phone_number}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="business-card">
        <h3 style={{ marginTop: 0 }}>Biography</h3>
        <div className="business-note-box">
          {user.biography?.trim() || 'No biography provided.'}
        </div>
      </div>

      <div className="business-card">
        <h3 style={{ marginTop: 0 }}>Qualification Summary</h3>

        <div className="business-grid">
          <div className="business-field">
            <label>Qualification ID</label>
            <span>{qualification?.id ?? '-'}</span>
          </div>

          <div className="business-field">
            <label>Position Type</label>
            <span>{job.position_type?.name}</span>
          </div>

          <div className="business-field">
            <label>Last Updated</label>
            <span>{qualification?.updatedAt ? new Date(qualification.updatedAt).toLocaleString() : '-'}</span>
          </div>

          <div className="business-field" style={{ gridColumn: '1 / -1' }}>
            <label>Qualification Note</label>
            <div className="business-note-box">
              {qualification?.note?.trim() || 'No qualification note provided.'}
            </div>
          </div>
        </div>

        <div className="business-file-links">
          {qualification?.document && (
            <a
              className="business-link-btn"
              href={`${baseUrl}${qualification.document}`}
              target="_blank"
              rel="noreferrer"
            >
              Open qualification document
            </a>
          )}

          {user.resume && (
            <a
              className="business-link-btn"
              href={`${baseUrl}${user.resume}`}
              target="_blank"
              rel="noreferrer"
            >
              Open resume
            </a>
          )}
        </div>
      </div>
    </div>
  );
}