import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import client from "../../api/client";
import './Interests.css';

//gpt to help debug 

export default function Interests() {
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [interests, setInterests] = useState([]);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [negotiating, setNegotiating] = useState(null);
    const [inNegotiation, setInNegotiation] = useState(false);
    const [isDiscoverable, setIsDiscoverable] = useState(true);
    const navigate = useNavigate();
    const limit = 10;

    useEffect(() => {
        if (localStorage.getItem('role') !== 'regular') {
            navigate('/');
            return;
        }
        fetchInterests();
    }, [page]);

    async function fetchInterests() {
        setLoading(true);
        try {
            const [intRes, negRes, meRes] = await Promise.all([
                client.get('/users/me/interests', { params: { page, limit } }),
                client.get('/negotiations/me').catch(() => ({ data: null })),
                client.get('/users/me')
            ]);
            setInterests(intRes.data.results || []);
            setTotal(intRes.data.count || 0);
            setInNegotiation(!!negRes.data);
            setIsDiscoverable(!!(meRes.data?.activated && !meRes.data?.suspended && meRes.data?.available));
        } catch {
            setError("Failed to load interests.");
        } finally {
            setLoading(false);
        }
    }

    async function handleNegotiate(interestId) {
        setNegotiating(interestId);
        try {
            await client.post('/negotiations', {interest_id: interestId});
            alert('Negotiation started.')
            fetchInterests();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to start negotiation.');
        } finally {
            setNegotiating(null);
        }
    }

    function formatDateTime(iso) {
        return new Date(iso).toLocaleString([], {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));

    function getNegotiationBlockReason(item) {
        if (!item.mutual) return 'Negotiation starts after both sides express interest.';
        if (item.job.status !== 'open') return 'Job is no longer open for negotiation.';
        if (item.has_active_negotiation_for_interest) return 'You are already in negotiation for this job.';
        if (item.has_prior_negotiation_for_interest) return 'You have already negotiated this job before.';
        if (item.business_has_active_other_negotiation) return 'Business is already in negotiation with another candidate.';
        if (inNegotiation) return 'You already have an active negotiation. Finish it before starting another one.';
        if (!isDiscoverable) return 'Set your profile to available to become discoverable before starting negotiation.';
        return '';
    }

    if (loading) return <div className="int-status">Loading...</div>;
    if (error) return <div className="int-status int-error">{error}</div>;

    return (
        <div className="interest-page">
            <div className="int-header">
                <h1>My Interests</h1>
                <p>Jobs you have expressed interest in.</p>
            </div>

            {inNegotiation && (
                <div className="int-negotiation-warning">
                    You are in an active negotiation. Continue in
                    <Link to="/negotiation"> Negotiation</Link> to view the negotiation chat.
                </div>
            )}

            {interests.length === 0 && (
                <div className="int-empty">You haven't expressed interest in any jobs yet.</div>
            )}

            <div className="int-list">
                {interests.map(item => {
                    const canNegotiate = item.mutual
                        && item.job.status === 'open'
                        && !item.has_active_negotiation_for_interest
                        && !item.business_has_active_other_negotiation
                        && !inNegotiation
                        && isDiscoverable;
                    const blockReason = getNegotiationBlockReason(item);
                    return (
                        <div key={item.interest_id} className="int-card">
                            <div className="int-card-top">
                                <div>
                                    <h3> {item.job.position_type.name}</h3>
                                    <p className="int-business">{item.job.business.business_name}</p>
                                </div>
                                <div className="int-badges">
                                    <span className={`int-badge status-${item.job.status}`}>
                                        {item.job.status}
                                    </span>
                                    {item.mutual && (
                                        <span className="int-badge mutual">Mutual</span>
                                    )}
                                </div>
                            </div>
                            
                            <div className="int-details">
                                <span>${item.job.salary_min}-${item.job.salary_max}/hr</span>
                                <span>{formatDateTime(item.job.start_time)}-{formatDateTime(item.job.end_time)}</span>
                            </div>

                            {item.mutual && (
                                <p className="int-mutual-note">
                                    Both you and the business are interested.
                                    {canNegotiate ? ' You can start a negotiation.' : ` ${blockReason}`}
                                </p>
                            )}

                            <div className="int-actions">
                                <Link to={`/jobs/${item.job.id}`} className="int-btn secondary">View Job</Link>
                                {canNegotiate && (
                                    <button
                                        className="int-btn negotiate"
                                        onClick={() => handleNegotiate(item.interest_id)}
                                        disabled={negotiating === item.interest_id}
                                    >
                                        {negotiating === item.interest_id ? 'Starting...' : 'Start Negotiation'}
                                    </button>
                                )}
                                {inNegotiation && item.mutual && (
                                    <Link to="/negotiation" className="int-btn negotiate">View Negotiation</Link>
                                )}
                            </div>
                        </div>
                    )
                })}
            </div>

            {totalPages > 1 && (
                <div className="int-pagination">
                    <button onClick={() => setPage(p => p - 1)} disabled={page === 1}>Previous</button>
                    <span>Page {page} of {totalPages}</span>
                    <button onClick={() => setPage(p => p + 1)} disabled={page === totalPages}>Next</button>
                </div>
            )}
        </div>
    )
}