import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './AdminBusinesses.css';

// ChatGPT was used to generate parts of the code.
export default function AdminBusinesses() {
  const navigate = useNavigate();

  const [businesses, setBusinesses] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [activatedFilter, setActivatedFilter] = useState('');
  const [verifiedFilter, setVerifiedFilter] = useState('');
  const [sort, setSort] = useState('');
  const [order, setOrder] = useState('asc');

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

    async function loadBusinesses() {
      setLoading(true);
      setError('');

      try {
        const params = { page, limit, order };
        if (keyword) params.keyword = keyword;
        if (sort) params.sort = sort;
        if (activatedFilter !== '') params.activated = activatedFilter;
        if (verifiedFilter !== '') params.verified = verifiedFilter;

        const response = await client.get('/businesses', { params });
        if (cancelled) return;

        setBusinesses(response.data.results || []);
        setTotal(response.data.count || 0);
      } catch (err) {
        if (cancelled) return;

        if (err.response?.status === 403) {
          navigate('/');
          return;
        }

        setError('Failed to load businesses.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadBusinesses();

    return () => {
      cancelled = true;
    };
  }, [page, keyword, activatedFilter, verifiedFilter, sort, order, navigate]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(total / limit);
    return pages > 0 ? pages : 1;
  }, [total]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setKeyword(input.trim());
  }

  async function handleVerificationToggle(business) {
    setActionError('');
    setBusyById((prev) => ({ ...prev, [business.id]: true }));

    try {
      const response = await client.patch(`/businesses/${business.id}/verified`, {
        verified: !business.verified,
      });

      const updatedBusiness = response.data;
      setBusinesses((prev) =>
        prev.map((b) =>
          b.id === updatedBusiness.id
            ? {
                ...b,
                verified: updatedBusiness.verified,
                activated: updatedBusiness.activated,
              }
            : b
        )
      );
    } catch {
      setActionError('Could not update verification status.');
    } finally {
      setBusyById((prev) => ({ ...prev, [business.id]: false }));
    }
  }

  return (
    <div className="admin-businesses-page">
      <div className="admin-businesses-header">
        <h1>Manage Businesses</h1>
      </div>

      <div className="admin-businesses-search">
        <form className="admin-businesses-form" onSubmit={handleSearchSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by business name, owner, email, address, phone..."
          />
          <button type="submit">Search</button>
        </form>

        <div className="admin-businesses-filters">
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Sort by</option>
            <option value="business_name">Business Name</option>
            <option value="email">Email</option>
            <option value="owner_name">Owner Name</option>
          </select>

          <select
            value={order}
            onChange={(e) => {
              setOrder(e.target.value);
              setPage(1);
            }}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>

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
            value={verifiedFilter}
            onChange={(e) => {
              setVerifiedFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Verification States</option>
            <option value="true">Verified</option>
            <option value="false">Not Verified</option>
          </select>
        </div>
      </div>

      {loading && <div className="admin-businesses-status">Loading...</div>}
      {!loading && error && <div className="admin-businesses-status admin-businesses-error">{error}</div>}
      {!loading && !error && actionError && (
        <div className="admin-businesses-status admin-businesses-error">{actionError}</div>
      )}

      {!loading && !error && businesses.length === 0 && (
        <div className="admin-businesses-status">No businesses found.</div>
      )}

      {!loading && !error && businesses.length > 0 && (
        <div className="admin-businesses-grid">
          {businesses.map((business) => (
            <div className="admin-business-card" key={business.id}>
              <div className="admin-business-main">
                <div className="admin-business-avatar">
                  {business.business_name?.[0]?.toUpperCase() || 'B'}
                </div>

                <div className="admin-business-info">
                  <h3>{business.business_name}</h3>
                  <p>Owner: {business.owner_name || 'N/A'}</p>
                  <p>{business.email}</p>
                  <p>{business.phone_number || 'Phone not listed'}</p>
                  <p>{business.postal_address || 'Address not listed'}</p>
                </div>
              </div>

              <div className="admin-business-meta">
                <span className={`badge ${business.activated ? 'badge-active' : 'badge-inactive'}`}>
                  {business.activated ? 'Activated' : 'Not Activated'}
                </span>
                <span className={`badge ${business.verified ? 'badge-verified' : 'badge-unverified'}`}>
                  {business.verified ? 'Verified' : 'Not Verified'}
                </span>
              </div>

              <button
                type="button"
                className={`verify-btn ${business.verified ? 'unverify' : 'verify'}`}
                onClick={() => handleVerificationToggle(business)}
                disabled={Boolean(busyById[business.id])}
              >
                {busyById[business.id]
                  ? 'Saving...'
                  : business.verified
                    ? 'Unverify Business'
                    : 'Verify Business'}
              </button>
            </div>
          ))}
        </div>
      )}

      {!loading && !error && total > 0 && (
        <div className="admin-businesses-pagination">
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
