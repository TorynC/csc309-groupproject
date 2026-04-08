import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import client from "../../api/client";
import './JobDetail.css';

export default function JobDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [job, setJob] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [interested, setInterested] = useState(false);
    const [interestLoading, setInterestLoading] = useState(false);
    const [inNegotiation, setInNegotiation] = useState(false);

    useEffect(() => {
        const role = localStorage.getItem('role');
        if (role !== 'regular') { navigate('/'); return; }

        Promise.all([
            client.get(`/jobs/${id}`),
            client.get('/users/me/interests', { params: { limit: 100 } }),
            client.get('/negotiations/me').catch(() => ({ data: null }))
        ]).then(([jobRes, intRes, negRes]) => {
            setJob(jobRes.data);
            const match = intRes.data.results?.find(i => i.job.id === parseInt(id));
            setInterested(!!match);
            setInNegotiation(!!negRes.data);
        }).catch(err => {
            if (err.response?.status === 404) setError('Job not found.');
            else if (err.response?.status === 403) setError('You are not qualified for this job.');
            else setError('Failed to load job.');
        }).finally(() => setLoading(false));
    }, [id]);

    async function handleInterest() {
        setInterestLoading(true);
        try {
            await client.patch(`/jobs/${id}/interested`, {interested: !interested});
            setInterested(prev => !prev);
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to updated interest');
        } finally {
            setInterestLoading(false);
        }
    }

    function formatDateTime(iso) {
        return new Date(iso).toLocaleString([], {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        })
    }

    if (loading) return <div className="jd-status">Loading...</div>;
    if (error) return (
        <div className="jd-status">
        <div className="jd-error">{error}</div>
        <Link to="/jobs" className="back">Back to Jobs</Link>
        </div>
    );

    return (
        <div className="jd-page">
            <Link to={'/jobs'} className="back">Back to Jobs</Link>

            <div className="jd-card">
                <div className="jd-header">
                    <div>
                        <h1>{job.position_type.name}</h1>
                        <p className="jd-business">{job.business.business_name}</p>
                    </div>
                    <span className={`jd-status-badge status-${job.status}`}>{job.status}</span>
                </div>

                <div className="jd-details">
                    <div className="jd-detail-item">
                        <span className="jd-label">Salary</span>
                        <span>${job.salary_min}-${job.salary_max}/hr</span>
                    </div>
                    <div className="jd-detail-item">
                        <span className="jd-label">Start:</span>
                        <span>{formatDateTime(job.start_time)}</span>
                    </div>
                    <div className="jd-detail-item">
                        <span className="jd-label">End:</span>
                        <span>{formatDateTime(job.end_time)}</span>
                    </div>
                    {job.note && (
                        <div className="jd-detail-item">
                            <span className="jd-label">Note</span>
                            <span>{job.note}</span>
                        </div>   
                    )}
                </div>

                {job.status === 'open' && (
                    <div className="jd-interest">
                        {inNegotiation && interested ? (
                            <p className="jd-interested-note">You are currently in a negotiation for this job.</p>
                        ) : (
                            <button
                                className={`jd-interest-btn ${interested ? 'withdraw' : 'express'}`}
                                onClick={handleInterest}
                                disabled={interestLoading}
                            >
                                {interestLoading ? '...' : interested ? 'Withdraw Interest' : 'Express Interest'}
                            </button>
                        )}
                        {interested && !inNegotiation && (
                            <p className="jd-interested-note">You have expressed interest in this job.</p>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}