import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import './Jobs.css';
import client from "../../api/client";

export default function Jobs() {
    const navigate = useNavigate();
    const [jobs, setJobs] = useState([]);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [sort, setSort] = useState('start_time');
    const [order, setOrder] = useState('asc');
    const [positionTypes, setPositionTypes] = useState([]);
    const [positionTypeId, setPositionTypeId] = useState('');
    const limit = 10;

    useEffect(() => {
        client.get("/position-types").then(res => setPositionTypes(res.data.results || res.data));
    }, []);

    useEffect(() => {
        const role = localStorage.getItem('role');
        if (role !== 'regular') {navigate('/'); return;}
        fetchJobs();
    }, [page, sort, order, positionTypeId])

    async function fetchJobs() {
        setLoading(true);
        setError("");
        try {
            const res = await client.get('/jobs', {params: {sort, order, page, limit, ...(positionTypeId && { position_type_id: positionTypeId })}});
            setJobs(res.data.results);
            setTotal(res.data.count);
        } catch (error) {
            if (error.response?.status === 403) {
                setError("You need approved qualifications to view jobs.");
            } else {
                setError('Failed to load jobs');
            }
        } finally {
            setLoading(false);
        }
    }

    const totalPages = Math.ceil(total /limit);

    function formatDate(iso) {
        return new Date(iso).toLocaleDateString('en-CA', {month: "short",day:"numeric", year: "numeric"});
    }

    function formatTime(iso) {
        return new Date(iso).toLocaleTimeString([], {hour: '2-digit', minute: "2-digit"});
    }

    return (
        <div className="job-page">
            <div className="jobs-header">
                <h1>Available Jobs</h1>
                <p>Jobs matching your approved qualifications.</p>
            </div>

            <div className="job-controls">
                <select value={sort} onChange={(e) => {setSort(e.target.value); setPage(1);}}>
                    <option value='start_time'>Start Time</option>
                    <option value='updatedAt'> Recently Updated</option>
                    <option value="salary_min"> Minimum Salary</option>
                    <option value="salary_max"> Max Salary</option>
                </select>
                <select value={order} onChange={e => {setOrder(e.target.value); setPage(1);}}>
                    <option value="asc">Ascending</option>
                    <option value="desc">Descending</option>
                </select>
                <select value={positionTypeId} onChange={e => { setPositionTypeId(e.target.value); setPage(1); }}>
                <option value="">All Position Types</option>
                {positionTypes.map(pt => (
                    <option key={pt.id} value={pt.id}>{pt.name}</option>
                ))}
                </select>
            </div>

            {loading && <div className="jobs-status">Loading...</div>}
            {error && <div className="jobs-error">{error}</div>}
            {!loading && !error && jobs.length === 0 && (
                <div className="jobs-status">No jobs available. Make sure you have approved qualifications.</div>
            )}

            <div className="jobs-list">
                {jobs.map(job => (
                    <Link to={`/jobs/${job.id}`} key={job.id} className="job-card">
                        <div className="job-card-top">
                            <div>
                                <h3>{job.position_type.name}</h3>
                                <p className="job-business">{job.business.business_name}</p>
                            </div>
                            <div className="job-salary">
                                ${job.salary_min}–${job.salary_max}/hr
                            </div>
                        </div>
                        <div className="job-card-bottom">
                            <span>{formatDate(job.start_time)}</span>
                            <span>{formatTime(job.start_time)} - {formatTime(job.end_time)}</span>
                            <span className="job-status-badge">{job.status}</span>
                        </div>
                    </Link>
                ))}
            </div>

            {totalPages > 1 && (
                <div className="job-pagination">
                    <button onClick={() => setPage(p => p-1)} disabled={page===1}>Previous</button>
                    <button onClick={() => setPage(p => p+1)} disabled={page === totalPages}>Next</button>
                </div>
            )}
        </div>
    )
}