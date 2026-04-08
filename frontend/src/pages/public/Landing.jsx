import { Link } from 'react-router-dom';
import './Landing.css';

export default function Landing() {
  const role = localStorage.getItem('role');

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-content">
          <h1>Find the Right Staff, Instantly </h1>
          <p>
            Temporary Staffing Platform.
          </p>
          <div className="hero-actions">
            <Link to={role === 'regular' ? '/jobs' : '/register?type=user'} className="cta-btn primary">Find Work</Link>
            <Link to={role === 'business' ? '/business/jobs' : '/register?type=business'} className="cta-btn secondary">Hire Staff</Link>
          </div>
        </div>
      </section>

      {/* This section was AI generated using ChatGPT*/}
      <section className="features">
        <div className="feature-card">
          <div className="feature-icon">🏢</div>
          <h3>Post Jobs Instantly</h3>
          <p>Create job postings in minutes and reach qualified candidates right away.</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">✅</div>
          <h3>Verified Qualifications</h3>
          <p>All worker qualifications are reviewed and approved by administrators.</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">🤝</div>
          <h3>Mutual Interest Matching</h3>
          <p>Jobs are filled only when both sides show interest — no surprises.</p>
        </div>
        <div className="feature-card">
          <div className="feature-icon">💬</div>
          <h3>Real-Time Negotiation</h3>
          <p>Negotiate terms directly through the platform with time-bounded offers.</p>
        </div>
      </section>

      <section className="cta-section">
        <h2>Ready to get started?</h2>
        <p>Join hundreds of businesses and workers on StaffLink.</p>
        <div className="cta-buttons">
          <Link to="/businesses" className="cta-btn secondary">Browse Businesses</Link>
          <Link to="/login" className="cta-btn primary">Login</Link>
        </div>
      </section>
    </div>
  );
}
