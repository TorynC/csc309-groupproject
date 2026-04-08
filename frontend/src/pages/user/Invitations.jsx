import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import client from "../../api/client";
import './Invitations.css';

//ChatGPT was used to help debug some issues with the code and 
// generate some parts of the code 

export default function Invitations() {
    const [invitations, setInvitations] = useState([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const limit = 10;
    const navigate = useNavigate();

    useEffect(() => {
        if (localStorage.getItem('role') !== 'regular') {
            navigate('/');
            return;
        }
        fetchInvitations();
    }, [page]);

    async function fetchInvitations() {
        setLoading(true);
        try {
            const res = await client.get("/users/me/invitations", {params: {page, limit}});
            setInvitations(res.data.results || []);
            setTotal(res.data.count|| 0);
        } catch {
            setError("Failed to load invitations.");
        } finally {
            setLoading(false);
        }
    }

    async function handleInterest(jobId, currentlyMutual) {
        try {
            await client.patch(`/jobs/${jobId}/interested`, {interested: !currentlyMutual})
            fetchInvitations();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to updated interest.');
        }
    }

    function formatDateTime(iso) {
        return new Date(iso).toLocaleString([], {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        })
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));
    if (loading) return <div className="inv-status">Loading...</div>;
    if (error) return <div className="inv-status inv-error">{error}</div>;

    return (
        <div className="inv-page">
            <div className="header">
                <h1>Invitations</h1>
                <p>Businesses that have expressed interest in hiring you.</p>
            </div>

            {invitations.length === 0 && (
                <div className="inv-empty">No invitations yet.</div>
            )}

            <div className="inv-list">
                {invitations.map(inv => (
                    <div key={inv.id} className="card">
                        <div className="card-top">
                            <div>
                                <h3>{inv.position_type.name}</h3>
                                <p className="inv-business">{inv.business.business_name}</p>
                            </div>
                            <span className={`inv-badge ${inv.mutual ? 'mutual' : 'pending'}`}>
                                {inv.mutual ? 'Mutual' : 'Invited'}
                            </span>
                        </div>

                        <div className="details">
                            <span>${inv.salary_min}–${inv.salary_max}/hr</span>
                            <span>{formatDateTime(inv.start_time)} → {formatDateTime(inv.end_time)}</span>
                        </div>

                        <div className="inv-actions">
                            <Link to={`/jobs/${inv.id}`} className="inv-btn secondary">View Job</Link>
                            <button
                                className={`inv-btn ${inv.mutual ? 'withdraw' : 'express'}`}
                                onClick={() => handleInterest(inv.id, inv.mutual)}
                            >
                                {inv.mutual ? 'Withdraw Interest' : 'Express Interest'}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
            {totalPages > 1 && (
                <div className="inv-pagination">
                    <button onClick={() => setPage(p => p - 1)} disabled={page === 1}>Previous</button>
                    <span>Page {page} of {totalPages}</span>
                    <button onClick={() => setPage(p => p + 1)} disabled={page === totalPages}>Next</button>
                </div>
            )}
        </div>
    )
}