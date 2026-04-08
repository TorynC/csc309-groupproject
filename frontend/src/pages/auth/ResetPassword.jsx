import { useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import client from "../../api/client";
import './ForgotPassword.css';

export default function ResetPassword() {
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    const tokenFromUrl = searchParams.get('token');
    const emailFromUrl = searchParams.get('email');

    const [password, setPassword] = useState("");
    const [confirmPass, setConfirmPass] = useState("");

    async function handleSubmit(e) {
        e.preventDefault();
        setError("");
        if (password !== confirmPass) {
            setError("Passwords don't match.");
            return;
        }
        setLoading(true);
        try {
            await client.post(`/auth/resets/${tokenFromUrl}`, { email: emailFromUrl, password });
            navigate('/login');
        } catch (err) {
            setError(err.response?.data?.error || 'Failed to reset password.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="forgot-page">
            <div className="card">
                <h1>Reset your password</h1>
                <form onSubmit={handleSubmit}>
                    <label >New Password:</label>
                    <input type="password" value={password} required onChange={e => setPassword(e.target.value)}/>
                    <label >Confirm Password:</label>
                    <input type="password" value={confirmPass} required onChange={e => setConfirmPass(e.target.value)}/>
                    {error && <div className="auth-error">{error}</div>}
                    <button type="submit" disabled={loading}>
                        {loading ? 'Resetting...' : 'Reset Password'}
                    </button>  
                </form>

                <div >
                    <Link to="/login" className="back-link">Back to Login</Link>
                </div>
            </div>
        </div>
    )
}