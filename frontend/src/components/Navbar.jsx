import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import client from '../api/client';
import './Navbar.css';

function decodeJwt(token) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(window.atob(normalized));
  } catch {
    return null;
  }
}

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const menuRef = useRef(null);

  const [account, setAccount] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notification, setNotification] = useState(null);
  const notifTimerRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadAccount() {
      const token = localStorage.getItem('token');
      if (!token) {
        if (!active) return;
        setAccount(null);
        return;
      }

      const payload = decodeJwt(token);
      const role = payload?.role;
      const endpoint = role === 'business' ? '/businesses/me' : role === 'regular' ? '/users/me' : null;

      if (!endpoint) {
        if (!active) return;
        setAccount({
          displayName: 'My Account',
          avatar: null,
          initial: 'A',
          role: role
        });
        return;
      }

      try {
        const response = await client.get(endpoint);
        if (!active) return;

        const data = response.data;
        const displayName = role === 'business'
          ? data.business_name
          : `${data.first_name || ''} ${data.last_name || ''}`.trim();

        setAccount({
          displayName: displayName || 'My Account',
          avatar: data.avatar ? `${import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000'}${data.avatar}` : null,
          initial: (displayName || 'A').charAt(0).toUpperCase(),
          role: role,
        });
      } catch {
        if (!active) return;
        localStorage.removeItem('token');
        localStorage.removeItem('tokenExpiresAt');
        localStorage.removeItem('role');
        setAccount(null);
      }
    }

    loadAccount();

    return () => {
      active = false;
    };
  }, [location.pathname]);

  // The code for notifying users when a negotiation has started was generated using ChatGPT.
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;
    const baseURL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';
    const socket = io(baseURL, { transports: ['websocket'], auth: { token } });

    function onStarted(payload) {
      if (!payload) return;
      const text = 'A negotiation has started. Click to view.';
      setNotification({ text, negotiationId: payload.negotiation_id });
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = setTimeout(() => setNotification(null), 60000);
    }

    socket.on('negotiation:started', onStarted);

    return () => {
      socket.off('negotiation:started', onStarted);
      socket.disconnect();
      clearTimeout(notifTimerRef.current);
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  function handleSignOut() {
    localStorage.removeItem('token');
    localStorage.removeItem('tokenExpiresAt');
    localStorage.removeItem('role');
    setMenuOpen(false);
    setAccount(null);
    navigate('/');
  }

  function openNegotiation() {
    if (notification?.negotiationId) {
      navigate('/negotiation');
      setNotification(null);
    }
  }

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand">FlexiJobs</Link>
      <div className="navbar-links">
        <Link to="/businesses">Businesses</Link>
        {!account && (
          <>
            <Link to="/login" className='btn-primary'>Login</Link>
            <Link to="/register" className="btn-primary">Sign Up</Link>
          </>
        )}

        {account && (
          <div className="profile-menu" ref={menuRef}>
            {notification && (
              <div className="neg-notification" onClick={openNegotiation} role="button">
                {notification.text}
              </div>
            )}
            <button
              type="button"
              className="avatar-button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {account.avatar ? (
                <img className="avatar-image" src={account.avatar} alt={account.displayName} />
              ) : (
                <span className="avatar-fallback">{account.initial}</span>
              )}
            </button>

            {menuOpen && (
              <div className="profile-dropdown" role="menu">
                <div className="profile-name">{account.displayName}</div>
                {account.role === 'administrator' ? (
                  <>
                    <Link to="/admin/users" role="menuitem" onClick={() => setMenuOpen(false)}>
                      Manage Users
                    </Link>
                    <Link to="/admin/businesses" role="menuitem" onClick={() => setMenuOpen(false)}>
                      Manage Businesses
                    </Link>
                    <Link to="/admin/position-types" role="menuitem" onClick={() => setMenuOpen(false)}>
                      Manage Position Types
                    </Link>
                    <Link to="/admin/qualifications" role="menuitem" onClick={() => setMenuOpen(false)}>
                      Review Qualifications
                    </Link>
                    <Link to="/admin/system" role="menuitem" onClick={() => setMenuOpen(false)}>
                      System Settings
                    </Link>
                  </>
                ) : account.role === 'regular' ? (
                  <>
                    <Link to='/user/profile' role='menuitem' onClick={() => setMenuOpen(false)}>
                      Profile
                    </Link>
                    <Link to='/user/qualifications' role='menuitem' onClick={() => setMenuOpen(false)}>
                      Qualifications
                    </Link>
                    <Link to={'/user/invitations'} role='menuitem' onClick={() => setMenuOpen(false)}>
                      Invitations
                    </Link>
                    <Link to='/jobs' role='menuitem' onClick={() => setMenuOpen(false)}>
                      Browse Jobs
                    </Link>
                    <Link to={'/user/interests'} role='menuitem' onClick={() => setMenuOpen(false)}>
                      Interests
                    </Link>
                    <Link to="/negotiation" role="menuitem" onClick={() => setMenuOpen(false)}>
                        Negotiation
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to='/business/profile' role='menuitem' onClick={() => setMenuOpen(false)}>
                      Profile
                    </Link>
                    <Link to='/business/jobs' role='menuitem' onClick={() => setMenuOpen(false)}>
                      Manage Jobs
                    </Link>
                    <Link to="/negotiation" role="menuitem" onClick={() => setMenuOpen(false)}>
                        Negotiation
                    </Link>
                  </>
                )}
                <div className="separation-line"></div>
                <button type="button" className="signout-btn" onClick={handleSignOut} role="menuitem">
                  Sign Out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
