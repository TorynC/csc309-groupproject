import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import client from "../../api/client";
import './UserProfile.css'

export default function UserProfile() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [qualifications, setQualifications] = useState([]);
    const [error, setError] = useState("");
    const [avatarUploading, setAvatarUploading] = useState(false);
    const [avatarError, setAvatarError] = useState("");
    const [resumeUploading, setResumeUploading] = useState(false);
    const [resumeError, setResumeError] = useState("");
    const [editing, setEditing] = useState(false);
    const [form, setForm] = useState({
        first_name: '',
        last_name: '',
        phone_number: '',
        postal_address: '',
        birthday: '',
        biography: ''
    });
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const role = localStorage.getItem('role');
        if (role !== 'regular') {navigate('/'); return;} 
        client.get("/users/me")
            .then(res => {
                setProfile(res.data)
                setQualifications(res.data.qualifications.filter(q => q.status ==='approved'));
            })
            .catch(() => setError('Failed to load profile'))
            .finally(() => setLoading(false));

    }, [navigate]);

    const handleAvatarChange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }

        setAvatarError('');
        setAvatarUploading(true);

        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await client.put('/users/me/avatar', formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });

            setProfile(prev => ({
                ...prev,
                avatar: res.data.avatar,
            }));
        } catch {
            setAvatarError('Failed to upload avatar. Please upload a PNG or JPEG image.');
        } finally {
            setAvatarUploading(false);
            event.target.value = '';
        }
    };

    const handleResumeChange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setResumeError('');
        setResumeUploading(true);

        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await client.put('/users/me/resume', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            setProfile(prev => ({ ...prev, resume: res.data.document || res.data.resume || res.data }));
        } catch {
            setResumeError('Failed to upload resume. Please upload a PDF.');
        } finally {
            setResumeUploading(false);
            event.target.value = '';
        }
    };

    const startEditing = () => {
        setForm({
            first_name: profile.first_name || '',
            last_name: profile.last_name || '',
            phone_number: profile.phone_number || '',
            postal_address: profile.postal_address || '',
            birthday: profile.birthday || '',
            biography: profile.biography || ''
        });
        setSaveError('');
        setEditing(true);
    };

    const cancelEditing = () => {
        setEditing(false);
        setSaveError('');
    };

    const handleFormChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const saveProfile = async () => {
        setSaveError('');
        setSaving(true);
        try {
            const payload = {
                first_name: form.first_name,
                last_name: form.last_name,
                phone_number: form.phone_number,
                postal_address: form.postal_address,
                birthday: form.birthday,
                biography: form.biography
            };
            const res = await client.patch('/users/me', payload);
            setProfile(prev => ({ ...prev, ...res.data }));
            setEditing(false);
        } catch (err) {
            setSaveError(err.response?.data?.error || 'Failed to save profile');
        } finally {
            setSaving(false);
        }
    };

    async function toggleAvailable() {
        try {
            const res = await client.patch('/users/me/available', { available: !profile.available });
            setProfile(prev => ({ ...prev, available: res.data.available }));
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to update availability.');
        }
    }

    if (loading) {
        return (
            <div className="loading">
                Loading...
            </div>
        )
    }

    if (error) {
        return (
            <div className="error">
                {error}
            </div>
        )
    }

    const baseUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

    return (
        <div className="user-profile-page">
            <div className="profile-card">
                <div className="avatar-wrapper">
                    <label className={`avatar ${avatarUploading ? 'avatar-disabled' : ''}`}>
                        {profile.avatar ? <img src={`${baseUrl}${profile.avatar}`} alt="avatar"/> :
                        <span>{profile.first_name?.[0]?.toUpperCase() ?? '?'}</span>}
                        <span className="avatar-overlay">{avatarUploading ? 'Uploading...' : 'Change Avatar'}</span>
                        <input
                            type="file"
                            accept="image/png,image/jpeg"
                            onChange={handleAvatarChange}
                            disabled={avatarUploading}
                        />
                    </label>
                    {avatarError && <p className="avatar-error">{avatarError}</p>}
                </div>

                <div className="main">
                    <h1>
                        {profile.first_name} {profile.last_name}
                        <button className="edit-button" onClick={startEditing}>Edit</button>
                    </h1>
                    <p className="email">{profile.email}</p>
                    <div className="badges">
                        <span className={`badge ${profile.available ? 'badge-green' : 'badge-gray'}`}>
                            {profile.available ? 'Available' : 'Unavailable'}
                        </span>
                        <button onClick={toggleAvailable} className="toggle-available-btn">
                            {profile.available ? 'Set Unavailable' : 'Set Available'}
                        </button>
                        {profile.suspended && <span className="badge badge-red">Suspended</span>}
                    </div>
                </div>
            </div>

            <div className="details">
                <div className="fields">
                    <span className="label">Phone</span>
                    <span>{profile.phone_number || '-'}</span>
                </div>
                <div className="fields">
                    <span className="label">Birthday</span>
                    <span>{profile.birthday || '-'}</span>
                </div>
                <div className="fields">
                    <span className="label">
                        Member Since
                    </span>
                    <span>{new Date(profile.createdAt).toLocaleDateString()}</span>
                </div>
                {profile.biography && (
                    <div className="fields bio">
                        <span className="label">About</span>
                        <span>{profile.biography}</span>
                    </div>
                )}
                <div className="fields">
                    <span className="label">Resume</span>
                    <div className="resume-row">
                        {profile.resume ? (
                            <a className="resume-link" href={`${baseUrl}${profile.resume}`} target="_blank" rel="noreferrer">View Resume</a>
                        ) : (
                            <span>No resume uploaded</span>
                        )}

                        <label className={`resume-upload ${resumeUploading ? 'disabled' : ''}`}>
                            <input
                                type="file"
                                accept="application/pdf"
                                onChange={handleResumeChange}
                                disabled={resumeUploading}
                            />
                            <span className="resume-button">{profile.resume ? 'Replace resume' : 'Upload resume'}</span>
                        </label>
                    </div>
                    {resumeError && <p className="resume-error">{resumeError}</p>}
                </div>
            </div>

            {qualifications.length > 0 && 
            (<div className="details">
                <h3>Approved Qualifications</h3>
                {qualifications.map(q => (
                    <div className="fields" key={q.id}>
                        <span>{q.position_type.name}</span>
                    </div>
                ))}
            </div>)}

            {editing && (
                <div className="modal-backdrop" role="dialog" aria-modal="true">
                    <div className="modal">
                        <button className="modal-close" onClick={cancelEditing} aria-label="Close">×</button>
                        <h2>Edit Profile</h2>
                        <div className="modal-body">
                            <div className="edit-form">
                                <div className="edit-row">
                                    <input name="first_name" placeholder="First name" value={form.first_name} onChange={handleFormChange} />
                                    <input name="last_name" placeholder="Last name" value={form.last_name} onChange={handleFormChange} />
                                </div>
                                <div className="edit-row">
                                    <input name="phone_number" placeholder="Phone number" value={form.phone_number} onChange={handleFormChange} />
                                </div>
                                <div className="edit-row">
                                    <input name="postal_address" placeholder="Postal address" value={form.postal_address} onChange={handleFormChange} />
                                </div>
                                <div className="edit-row">
                                    <input type="date" name="birthday" placeholder="YYYY-MM-DD" value={form.birthday} onChange={handleFormChange} />
                                </div>
                                <div className="edit-row">
                                    <textarea name="biography" placeholder="Biography" value={form.biography} onChange={handleFormChange} />
                                </div>
                                {saveError && <p className="save-error">{saveError}</p>}
                                <div className="edit-actions">
                                    <button className="save-button" onClick={saveProfile} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
                                    <button className="cancel-button" onClick={cancelEditing} disabled={saving}>Cancel</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

        </div>
    )
}
