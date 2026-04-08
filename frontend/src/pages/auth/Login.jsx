import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import './Login.css';
import client from "../../api/client";

/*AI generated function from ChatGPT*/
function parseJwt(token) {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64));
}

export default function Login() {
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e) {
        e.preventDefault();
        setError('');
        setLoading(true);
        try{
            const res = await client.post('/auth/tokens', {email, password});
            const {token} = res.data;
            const payload = parseJwt(token);

            localStorage.setItem('token', token);
            localStorage.setItem('role', payload.role);

            if (payload.role === 'regular') {
                navigate('/user/profile');
            }
            else if (payload.role === 'business') {
                navigate('/business/jobs');
            }
            else if (payload.role === 'administrator') {
                navigate('/admin/users');
            }
            else {
                navigate('/');
            }
        } catch (error) {
            const msg = error.response?.data.error;
            if (error.response?.status === 403) {
                setError('Account not activated.');
            } else {
                setError(msg || 'Invalid email or password');
            } 
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="login-page">
            <div className="login-card">
                <h1>Welcome Back</h1>
                <p className="login-subtitle">Sign into your account</p>

                {error && <div className="login-error">{error}</div>}

                <form onSubmit={handleSubmit} className="login-form">
                    <label>Email</label>
                    <input type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    />

                    <label>Password</label>
                    <input type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)} 
                    required
                    />

                    <button type="submit" disabled={loading} className="login-btn">
                        {loading ? 'Signing in...' : 'Login'}
                    </button>

                </form>

                <div className="login-links">
                    <Link to='/forgot-password'>Forgot password</Link>
                    <span></span>
                    <Link to='/register'>Don't have an account? Register here</Link>
                </div>
            </div>
        </div>
    )
};
