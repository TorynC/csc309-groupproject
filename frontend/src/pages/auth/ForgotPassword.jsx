import { useState } from "react";
import { Link } from "react-router-dom";
import client from "../../api/client";
import './ForgotPassword.css';

/* The design of the page and some of the code was taken from 
https://www.untitledui.com/react/components/forgot-password-pages*/


export default function ForgotPassword() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [resetToken, setResetToken] = useState("");

    async function handleSubmit(e) {
        e.preventDefault();
        setError("");
        setLoading(true);
        try {
            const res = await client.post('/auth/resets', {email});
            setResetToken(res.data.resetToken);
        } catch (err) {
            setError(err.response?.data?.error || "Failed to request reset");
        } finally {
            setLoading(false);
        }
    }

    if (resetToken) {
        return (
            <div className="forgot-page">
                <div className="card">
                    <div className="forgot-icon">🔑</div>
                    <h1>Reset Link Generated</h1>
                    <p>Use the link below to reset your password</p>
                    <div className="reset-token-box">
                        <Link to={`/reset-password?token=${resetToken}&email=${encodeURIComponent(email)}`}>
                            Click here to reset your password
                        </Link>
                    </div>
                </div>
            </div>
        )
    }
    
    return (
        <div className="forgot-page">
            <div className="card">
                <div className="forgot-icon">🔑</div>
                <h1>Forgot Password?</h1>
                <p>No worries, enter your email below to reset your password </p>
                <form onSubmit={handleSubmit}>
                    <label >Email:</label>
                    <input type="email" value={email} required onChange={e=>setEmail(e.target.value)} placeholder="Enter your email"/>
                    {error && <div className="auth-error">{error}</div>}
                    <button type="submit" disabled={loading}>
                        {loading ? 'Sending...' : 'Request Reset'}
                    </button>
                </form>
                <Link to={'/login'} className="back-link">Back to Login</Link>
            </div>
        </div>
    )
}