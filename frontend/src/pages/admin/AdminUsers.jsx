import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './AdminUsers.css';

// ChatGPT was used to generate parts of the code.
export default function AdminUsers() {
  const navigate = useNavigate();

  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [activatedFilter, setActivatedFilter] = useState('');
  const [suspendedFilter, setSuspendedFilter] = useState('');

  const [page, setPage] = useState(1);
  const [busyById, setBusyById] = useState({});

  const limit = 10;

  useEffect(() => {
    const role = localStorage.getItem('role');
    if (role !== 'administrator') {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadUsers() {
      setLoading(true);
      setError('');

      try {
        const params = { page, limit };
        if (keyword) params.keyword = keyword;
        if (activatedFilter !== '') params.activated = activatedFilter;
        if (suspendedFilter !== '') params.suspended = suspendedFilter;

        const response = await client.get('/users', { params });
        if (cancelled) return;

        setUsers(response.data.results || []);
        setTotal(response.data.count || 0);
      } catch (err) {
        if (cancelled) return;

        if (err.response?.status === 403) {
          navigate('/');
          return;
        }

        setError('Failed to load users.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadUsers();

    return () => {
      cancelled = true;
    };
  }, [page, keyword, activatedFilter, suspendedFilter, navigate]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(total / limit);
    return pages > 0 ? pages : 1;
  }, [total]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setKeyword(input.trim());
  }

  async function handleSuspensionToggle(user) {
    setActionError('');
    setBusyById((prev) => ({ ...prev, [user.id]: true }));

    try {
      const response = await client.patch(`/users/${user.id}/suspended`, {
        suspended: !user.suspended,
      });

      const updatedUser = response.data;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === updatedUser.id
            ? {
                ...u,
                suspended: updatedUser.suspended,
                activated: updatedUser.activated,
              }
            : u
        )
      );
    } catch {
      setActionError('Could not update suspension status.');
    } finally {
      setBusyById((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  return (
    <div className="admin-users-page">
      <div className="admin-users-header">
        <h1>Manage Users</h1>
      </div>

      <div className="admin-users-search">
        <form className="admin-users-form" onSubmit={handleSearchSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by name, email, address, phone..."
          />
          <button type="submit">Search</button>
        </form>

        <div className="admin-users-filters">
          <select
            value={activatedFilter}
            onChange={(e) => {
              setActivatedFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Activation States</option>
            <option value="true">Activated</option>
            <option value="false">Not Activated</option>
          </select>

          <select
            value={suspendedFilter}
            onChange={(e) => {
              setSuspendedFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Suspension States</option>
            <option value="true">Suspended</option>
            <option value="false">Not Suspended</option>
          </select>
        </div>
      </div>

      {loading && <div className="admin-users-status">Loading...</div>}
      {!loading && error && <div className="admin-users-status admin-users-error">{error}</div>}
      {!loading && !error && actionError && (
        <div className="admin-users-status admin-users-error">{actionError}</div>
      )}

      {!loading && !error && users.length === 0 && (
        <div className="admin-users-status">No users found.</div>
      )}

      {!loading && !error && users.length > 0 && (
        <div className="admin-users-grid">
          {users.map((user) => (
            <div className="admin-user-card" key={user.id}>
              <div className="admin-user-main">
                <div className="admin-user-avatar">
                  {user.first_name?.[0]?.toUpperCase() || 'U'}
                </div>

                <div className="admin-user-info">
                  <h3>
                    {user.first_name} {user.last_name}
                  </h3>
                  <p>{user.email}</p>
                  <p>{user.phone_number || 'Phone not listed'}</p>
                  <p>{user.postal_address || 'Address not listed'}</p>
                </div>
              </div>

              <div className="admin-user-meta">
                <span className={`badge ${user.activated ? 'badge-active' : 'badge-inactive'}`}>
                  {user.activated ? 'Activated' : 'Not Activated'}
                </span>
                <span className={`badge ${user.suspended ? 'badge-suspended' : 'badge-clear'}`}>
                  {user.suspended ? 'Suspended' : 'Active'}
                </span>
              </div>

              <button
                type="button"
                className={`suspend-btn ${user.suspended ? 'unsuspend' : 'suspend'}`}
                onClick={() => handleSuspensionToggle(user)}
                disabled={Boolean(busyById[user.id])}
              >
                {busyById[user.id]
                  ? 'Saving...'
                  : user.suspended
                    ? 'Unsuspend User'
                    : 'Suspend User'}
              </button>
            </div>
          ))}
        </div>
      )}

      {!loading && !error && total > 0 && (
        <div className="admin-users-pagination">
          <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1}>
            Prev
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= totalPages}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
