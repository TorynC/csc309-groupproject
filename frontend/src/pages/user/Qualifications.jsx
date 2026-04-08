import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../api/client";
import './Qualifications.css'

const STATUS_LABELS = {
  created: { label: 'Draft', color: 'gray' },
  submitted: { label: 'Submitted', color: 'blue' },
  revised: { label: 'Revised', color: 'blue' },
  approved: { label: 'Approved', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
};

export default function Qualifications() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [positionTypes, setPositionTypes] = useState([]);
    const [qualifications, setQualifications] = useState([]);
    const [editingId, setEditingId] = useState(''); 
    const [editNote, setEditNote] = useState("");
    const [creating, setCreating] = useState(false);
    const [selectedPt, setSelectedPt] = useState("");
    const [note, setNote] = useState('');
    const [createError, setCreateError] = useState("");
    const [createLoading, setCreateLoading] = useState(false);
    const [uploading, setUploading] = useState({});
    const [uploadError, setUploadError] = useState({});

    const navigate = useNavigate();

    useEffect(() => {
        const role = localStorage.getItem("role");
        if (role !== 'regular') {
            navigate('/');
            return;
        }
        fetchData();
    }, []);

    async function fetchData() {
        setLoading(true);
        try {
            const [meResponse, ptResponse] = await Promise.all([
            client.get('/users/me'),
            client.get('/position-types'),
        ]);
        setPositionTypes(ptResponse.data.results || ptResponse.data);
        setQualifications(meResponse.data.qualifications || []);
        } catch {
            setError("Failed to load data.");
        } finally {
            setLoading(false);
        }
    }

    const appliedPtIds = new Set(qualifications.map(q => q.position_type_id));
    const availablePts = positionTypes.filter(pt => !appliedPtIds.has(pt.id));

    async function handleCreate(e) {
        e.preventDefault();
        setCreateError("");
        setCreateLoading(true);
        try {
            await client.post('/qualifications', {
                position_type_id: parseInt(selectedPt),
                note,
        });
        setCreating(false);
        setSelectedPt('');
        setNote('');
        fetchData();
        } catch (err) {
            setCreateError(err.response?.data?.error || 'Failed to create.');
        } finally {
            setCreateLoading(false);
        }
    }

    async function handleSubmit(qual) {
        try {
            await client.patch(`/qualifications/${qual.id}`, { status: 'submitted' });
            fetchData();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to submit.');
        }
    }

    async function handleRevise(e, qual) {
        e.preventDefault();
        try {
        await client.patch(`/qualifications/${qual.id}`, { status: 'revised', note: editNote });
        setEditingId(null);
        fetchData();
        } catch (err) {
        alert(err.response?.data?.error || 'Failed to revise.');
        }
    }

    async function handleQualificationUpload(e, qual) {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadError(prev => ({ ...prev, [qual.id]: '' }));
        setUploading(prev => ({ ...prev, [qual.id]: true }));

        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await client.put(`/qualifications/${qual.id}/document`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            const documentPath = res.data.document || res.data.path || res.data;
            setQualifications(prev => prev.map(q => q.id === qual.id ? { ...q, document: documentPath } : q));
            fetchData();
        } catch (err) {
            setUploadError(prev => ({ ...prev, [qual.id]: err.response?.data?.error || 'Failed to upload document. Please upload a PDF.' }));
        } finally {
            setUploading(prev => ({ ...prev, [qual.id]: false }));
            e.target.value = '';
        }
    }

    if (loading) return <div className="status">Loading...</div>;
    if (error) return <div className="status error">{error}</div>;

    const baseUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

    return (
        <div className="qualification-page">
            <div className="header">
                <h1>Qualifications</h1>
                <p>Apply for position types and track your qualification status </p>
            </div>

            <div className="qualification-section">
                <h2>My Qualification Requests</h2>
                {qualifications.length === 0 && (
                    <div className="qualification-empty"> No qualification requests yet.</div>
                )}
                {qualifications.map(q => {
                    const s = STATUS_LABELS[q.status] || { label: q.status, color: 'gray' };
                    
                    return (
                        <div key={q.id} className="qualifications-card">
                            <div className="card-top">
                                <div>
                                    <h3>{q.position_type.name}</h3>
                                    <p className="updated"> Last updated: {new Date(q.updatedAt).toLocaleDateString()}</p>
                                </div>
                                <span className={`qual-badge qual-badge-${s.color}`}>{s.label}</span>
                            </div>

                            <div className="qualification-document">
                                <label className="qual-doc-label">Document</label>
                                <div className="resume-row">
                                    {q.document ? (
                                        <a className="resume-link" href={`${baseUrl}${q.document}`} target="_blank" rel="noreferrer">View Document</a>
                                    ) : (
                                        <span>No document uploaded</span>
                                    )}

                                    <label className={`resume-upload ${uploading[q.id] ? 'disabled' : ''}`}>
                                        <input
                                            type="file"
                                            accept="application/pdf"
                                            onChange={e => handleQualificationUpload(e, q)}
                                            disabled={uploading[q.id]}
                                        />
                                        <span className="resume-button">{q.document ? 'Replace document' : 'Upload document'}</span>
                                    </label>
                                </div>
                                {uploadError[q.id] && <p className="resume-error">{uploadError[q.id]}</p>}
                            </div>

                            {q.status === 'created' && (
                                <button className="qual-btn primary" onClick={() => handleSubmit(q)}>
                                Submit for Review
                                </button>
                            )}

                            {(q.status === 'rejected' || q.status === 'approved') && editingId !== q.id && (
                                <button className="qual-btn secondary" onClick={() => {setEditingId(q.id); setEditNote('');}}>
                                Revise & Resubmit
                                </button>
                            )}

                            {editingId === q.id && (
                                <form onSubmit={e => handleRevise(e,q)} className="qual-revise-form">
                                    <textarea value={editNote} onChange={e => setEditNote(e.target.value)}
                                    placeholder="Add a note explaining the revision"
                                    rows={3}    
                                    ></textarea>
                                    <div className="form-actions">
                                        <button type="submit" className="qual-btn primary">Submit Revision</button>
                                        <button type='button' className="qual-btn ghost" onClick={() => setEditingId(null)}>Cancel</button>
                                    </div>
                                </form>
                            )}

                            {(q.status === 'submitted' || q.status ==='revised') && (
                                <p className="qual-pending-note">Waiting for admin review</p>
                            )}
                        </div>
                    )
                })}
            </div>

            <div className="qualification-section">
                <div className="qual-section-header">
                    <h2>Request to create a new qualification</h2>
                    {!creating && availablePts.length > 0 && (
                        <button className="qual-btn primary" onClick={() => setCreating(true)}> New Application</button>
                    )}
                </div>

                {creating && (
                    <form onSubmit={handleCreate} className="qual-create-form">
                        <label> Position Types</label>
                        <select value={selectedPt} onChange={e => setSelectedPt(e.target.value)} required>
                            <option value="">Select a position type</option>
                            {availablePts.map(pt => (
                                <option key={pt.id} value={pt.id}>{pt.name}</option>
                            ))}
                        </select>

                        <label> Note (optional)</label>
                        <textarea
                            value={note}
                            onChange={e => setNote(e.target.value)}
                            placeholder="Describe your experience or qualifications"
                            rows={3}
                        />

                        {createError && <div className="qual-create-error">{createError}</div>}

                        <div className="form-actions">
                            <button type="submit" className="qual-btn primary" disabled={createLoading}>
                                {createLoading ? 'Creating...' : 'Create Application'}
                            </button>
                            <button type="button" className="qual-btn ghost" onClick={() => setCreating(false)}>Cancel</button>
                        </div>
                    </form>
                )}
            </div>
            {availablePts.length === 0 && !creating && (
                <div className="qual-empty">You have applied for all available position types.</div>
            )}
        </div>
    )
}