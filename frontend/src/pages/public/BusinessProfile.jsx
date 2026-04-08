import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import client from "../../api/client";
import './BusinessProfile.css';

export default function BusinessProfile() {
    const {id} = useParams();
    const [business, setBusiness] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        client.get(`/businesses/${id}`)
        .then(res => setBusiness(res.data))
        .catch(err => {
            if (err.response?.status === 404) setError("Business not found.");
            else setError("Failed to load business.");
        })
        .finally(() => setLoading(false));
    }, [id]);

    if (loading) return <div className="loading">Loading...</div>
    if (error) return <div className="error">{error}</div>

    return (
        <div className="business-profile">
            <Link to='/businesses' className="bp-back">Return</Link>
            <div className="profile-card">
                {/*This avatar section was generated using ChatGPT to figure out how to display the avatar*/}
                <div className="avatar">
                    {business.avatar
                        ? <img src={`${import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000'}${business.avatar}`} alt={business.business_name} />
                        : <div className="bp-avatar-placeholder">{business.business_name?.[0]?.toUpperCase() ?? 'B'}</div>
                    }
                </div>

                <div className="bp-info">
                    <h1>{business.business_name}</h1>
                    <p className="email">{business.email}</p>
                    <p className="phone">{business.phone_number || "Not listed"}</p>
                    <p className="address">{business.postal_address || "Not listed"}</p>
                </div>
            </div>

            {business.biography && (
                <div className="biography">
                    <h2>About</h2>
                    <p>{business.biography}</p>
                </div>
            )}
        </div>
    )
};