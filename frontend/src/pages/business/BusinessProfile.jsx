import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './BusinessWorkspace.css';

const emptyForm = {
  business_name: '',
  owner_name: '',
  phone_number: '',
  postal_address: '',
  biography: '',
  lon: '',
  lat: '',
};

export default function BusinessAccountProfile() {
  const navigate = useNavigate();

  const baseUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [saveError, setSaveError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');

  useEffect(() => {
    if (localStorage.getItem('role') !== 'business') {
      navigate('/');
      return;
    }

    loadProfile();

  }, [navigate]);

  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const res = await client.get('/businesses/me');
      setProfile(res.data);

    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load business profile.');
    } finally {
      setLoading(false);
    }
  }

  function startEditing() {
    if (!profile) return;
    setForm({
      business_name: profile.business_name || '',
      owner_name: profile.owner_name || '',
      phone_number: profile.phone_number || '',
      postal_address: profile.postal_address || '',
      biography: profile.biography || '',
      lon: profile.location?.lon ?? '',
      lat: profile.location?.lat ?? '',
    });
    setEditing(true);
    setSaveError('');
    setSaveSuccess('');
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function saveProfile() {
    setSaving(true);
    setSaveError('');
    setSaveSuccess('');

    try {
      const payload = {
        business_name: form.business_name,
        owner_name: form.owner_name,
        phone_number: form.phone_number,
        postal_address: form.postal_address,
        biography: form.biography,
        location: {
          lon: Number(form.lon),
          lat: Number(form.lat),
        },
      };

      const res = await client.patch('/businesses/me', payload);

      setProfile((prev) => ({
        ...prev,
        ...res.data,

        location: res.data.location || prev.location,
      }));

      setEditing(false);
      setSaveSuccess('Business profile updated.');

    } catch (err) {
      setSaveError(err.response?.data?.error || 'Failed to save business profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setAvatarUploading(true);
    setAvatarError('');

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await client.put('/businesses/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setProfile((prev) => ({ ...prev, avatar: res.data.avatar }));
    } catch (err) {
      setAvatarError(err.response?.data?.error || 'Failed to upload avatar. Please use PNG or JPEG.');
    } finally {

      setAvatarUploading(false);
      event.target.value = '';
    }
  }

  if (loading) return <div className="business-shell">Loading...</div>;
  if (error) return <div className="business-shell"><div className="business-error">{error}</div></div>;

//   ChatGPT was used to help structure the page layout.
  return (
    <div className="business-shell">
      <div className="business-toolbar">
        <div className="business-title-block">
          <h1>Business Profile</h1>
          <p>Manage public information that clinics and candidates will see.</p>
        </div>
        <div className="business-actions">
          {!editing ? (
            <button className="business-btn" onClick={startEditing}>Edit Profile</button>
          ) : (
            <>
              <button className="business-btn-secondary" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button className="business-btn" disabled={saving} onClick={saveProfile}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          )}
        </div>
      </div>
      {saveSuccess && <div className="business-success">{saveSuccess}</div>}
      {saveError && <div className="business-error">{saveError}</div>}
      {avatarError && <div className="business-error">{avatarError}</div>}

      <div className="business-card">
        <div className="business-avatar-wrap">
          <label className="business-avatar-upload" title="Upload avatar">
            {profile.avatar ? (
              <img src={`${baseUrl}${profile.avatar}`} alt={profile.business_name} />
            ) : (
              <span>{(profile.business_name || '?').charAt(0).toUpperCase()}</span>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg"
              disabled={avatarUploading}
              onChange={handleAvatarChange}
            />
          </label>

          <div>
            <h2 style={{ margin: 0 }}>{profile.business_name}</h2>
            <div style={{ color: '#6b7280', marginTop: 4 }}>{profile.email}</div>

            <div className="business-status-row">
              <span className={`business-badge ${profile.verified ? 'verified' : 'unverified'}`}>
                {profile.verified ? 'Verified' : 'Unverified'}
              </span>
              <span className={`business-badge ${profile.activated ? 'approved' : 'pending'}`}>
                {profile.activated ? 'Activated' : 'Not activated'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="business-card">
        {!editing ? (
          <div className="business-grid">
            <div className="business-field">
              <label>Owner Name</label>
              <span>{profile.owner_name || '-'}</span>
            </div>

            <div className="business-field">
              <label>Phone</label>
              <span>{profile.phone_number || '-'}</span>
            </div>

            <div className="business-field">
              <label>Postal Address</label>
              <span>{profile.postal_address || '-'}</span>
            </div>

            <div className="business-field">
              <label>Longitude</label>
              <span>{profile.location?.lon ?? '-'}</span>
            </div>

            <div className="business-field">
              <label>Latitude</label>
              <span>{profile.location?.lat ?? '-'}</span>
            </div>

            <div className="business-field">
              <label>Member Since</label>
              <span>{profile.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '-'}</span>
            </div>

            <div className="business-field" style={{ gridColumn: '1 / -1' }}>
              <label>Biography</label>
              <div className="business-note-box">
                {profile.biography?.trim() || 'No biography added yet.'}
              </div>
            </div>
          </div>
        ) : (
          <div className="business-grid">
            <div className="business-field">
              <label>Business Name</label>
              <input name="business_name" value={form.business_name} onChange={handleChange} />
            </div>

            <div className="business-field">
              <label>Owner Name</label>
              <input name="owner_name" value={form.owner_name} onChange={handleChange} />
            </div>

            <div className="business-field">
              <label>Phone</label>
              <input name="phone_number" value={form.phone_number} onChange={handleChange} />
            </div>

            <div className="business-field">
              <label>Postal Address</label>
              <input name="postal_address" value={form.postal_address} onChange={handleChange} />
            </div>

            <div className="business-field">
              <label>Longitude</label>
              <input name="lon" type="number" step="any" value={form.lon} onChange={handleChange} />
            </div>

            <div className="business-field">
              <label>Latitude</label>
              <input name="lat" type="number" step="any" value={form.lat} onChange={handleChange} />
            </div>

            <div className="business-field" style={{ gridColumn: '1 / -1' }}>
              <label>Biography</label>
              <textarea name="biography" value={form.biography} onChange={handleChange} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}