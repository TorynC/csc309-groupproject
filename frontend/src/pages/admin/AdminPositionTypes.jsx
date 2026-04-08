import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './AdminPositionTypes.css';

// ChatGPT was used to generate parts of the code, including the modal overlay.
export default function AdminPositionTypes() {
  const navigate = useNavigate();

  const [positionTypes, setPositionTypes] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [hiddenFilter, setHiddenFilter] = useState('');
  const [nameOrder, setNameOrder] = useState('asc');
  const [qualifiedOrder, setQualifiedOrder] = useState('asc');

  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newHidden, setNewHidden] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editHidden, setEditHidden] = useState(false);

  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);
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

    async function loadPositionTypes() {
      setLoading(true);
      setError('');

      try {
        const params = {
          page,
          limit,
          name: nameOrder,
          num_qualified: qualifiedOrder,
        };

        if (keyword) params.keyword = keyword;
        if (hiddenFilter !== '') params.hidden = hiddenFilter;

        const response = await client.get('/position-types', { params });
        if (cancelled) return;

        setPositionTypes(response.data.results || []);
        setTotal(response.data.count || 0);
      } catch (err) {
        if (cancelled) return;

        if (err.response?.status === 403) {
          navigate('/');
          return;
        }

        setError('Failed to load position types.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadPositionTypes();

    return () => {
      cancelled = true;
    };
  }, [page, keyword, hiddenFilter, nameOrder, qualifiedOrder, refreshTick, navigate]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(total / limit);
    return pages > 0 ? pages : 1;
  }, [total]);

  function refreshList() {
    setRefreshTick((t) => t + 1);
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setKeyword(input.trim());
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    setActionError('');

    const payload = {
      name: newName.trim(),
      description: newDescription.trim(),
      hidden: newHidden,
    };

    if (!payload.name || !payload.description) {
      setActionError('Name and description are required.');
      return;
    }

    setCreating(true);
    try {
      await client.post('/position-types', payload);
      setNewName('');
      setNewDescription('');
      setNewHidden(false);
      setShowCreateModal(false);
      setPage(1);
      refreshList();
    } catch {
      setActionError('Could not create position type.');
    } finally {
      setCreating(false);
    }
  }

  function startEditing(positionType) {
    setEditingId(positionType.id);
    setEditName(positionType.name || '');
    setEditDescription(positionType.description || '');
    setEditHidden(Boolean(positionType.hidden));
    setActionError('');
  }

  function cancelEditing() {
    setEditingId(null);
    setEditName('');
    setEditDescription('');
    setEditHidden(false);
  }

  async function saveEdit(id) {
    setActionError('');

    const payload = {};
    if (editName.trim()) payload.name = editName.trim();
    if (editDescription.trim()) payload.description = editDescription.trim();
    payload.hidden = editHidden;

    setBusyById((prev) => ({ ...prev, [id]: true }));
    try {
      const response = await client.patch(`/position-types/${id}`, payload);
      const updated = response.data;

      setPositionTypes((prev) =>
        prev.map((pt) =>
          pt.id === id
            ? {
                ...pt,
                name: updated.name ?? pt.name,
                description: updated.description ?? pt.description,
                hidden: updated.hidden ?? pt.hidden,
              }
            : pt
        )
      );

      cancelEditing();
    } catch {
      setActionError('Could not update position type.');
    } finally {
      setBusyById((prev) => ({ ...prev, [id]: false }));
    }
  }

  async function toggleHidden(positionType) {
    setActionError('');
    setBusyById((prev) => ({ ...prev, [positionType.id]: true }));

    try {
      const response = await client.patch(`/position-types/${positionType.id}`, {
        hidden: !positionType.hidden,
      });

      const updated = response.data;
      setPositionTypes((prev) =>
        prev.map((pt) =>
          pt.id === positionType.id
            ? {
                ...pt,
                hidden: updated.hidden ?? !positionType.hidden,
              }
            : pt
        )
      );
    } catch {
      setActionError('Could not update hidden status.');
    } finally {
      setBusyById((prev) => ({ ...prev, [positionType.id]: false }));
    }
  }

  async function deletePositionType(positionType) {
    setActionError('');
    setBusyById((prev) => ({ ...prev, [positionType.id]: true }));

    try {
      await client.delete(`/position-types/${positionType.id}`);
      setPositionTypes((prev) => prev.filter((pt) => pt.id !== positionType.id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      if (err.response?.status === 409) {
        setActionError('Deletion blocked: this position type has qualified regular users.');
      } else {
        setActionError('Could not delete position type.');
      }
    } finally {
      setBusyById((prev) => ({ ...prev, [positionType.id]: false }));
    }
  }

  return (
    <div className="admin-position-types-page">
      <div className="admin-position-types-header">
        <h1>Manage Position Types</h1>
        <button type="button" className="add-new-btn" onClick={() => setShowCreateModal(true)}>
          Add New
        </button>
      </div>

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>Create Position Type</h2>
            <form className="admin-position-create" onSubmit={handleCreateSubmit}>
              <div className="create-grid">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Position name"
                  required
                />
                <textarea
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Description"
                  rows={4}
                  required
                />
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={newHidden}
                    onChange={(e) => setNewHidden(e.target.checked)}
                  />
                  Hidden
                </label>
                <div className="modal-actions">
                  <button type="button" className="cancel-btn" onClick={() => setShowCreateModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" disabled={creating}>
                    {creating ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="admin-position-search">
        <form className="admin-position-form" onSubmit={handleSearchSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by name or description..."
          />
          <button type="submit">Search</button>
        </form>

        <div className="admin-position-filters">
          <select
            value={hiddenFilter}
            onChange={(e) => {
              setHiddenFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Visibility States</option>
            <option value="false">Visible</option>
            <option value="true">Hidden</option>
          </select>

          <select
            value={nameOrder}
            onChange={(e) => {
              setNameOrder(e.target.value);
              setPage(1);
            }}
          >
            <option value="asc">Name Asc</option>
            <option value="desc">Name Desc</option>
          </select>

          <select
            value={qualifiedOrder}
            onChange={(e) => {
              setQualifiedOrder(e.target.value);
              setPage(1);
            }}
          >
            <option value="asc">Qualified Asc</option>
            <option value="desc">Qualified Desc</option>
          </select>
        </div>
      </div>

      {loading && <div className="admin-position-status">Loading...</div>}
      {!loading && error && <div className="admin-position-status admin-position-error">{error}</div>}
      {!loading && !error && actionError && (
        <div className="admin-position-status admin-position-error">{actionError}</div>
      )}

      {!loading && !error && positionTypes.length === 0 && (
        <div className="admin-position-status">No position types found.</div>
      )}

      {!loading && !error && positionTypes.length > 0 && (
        <div className="admin-position-grid">
          {positionTypes.map((pt) => {
            const isEditing = editingId === pt.id;
            const isBusy = Boolean(busyById[pt.id]);

            return (
              <div className="admin-position-card" key={pt.id}>
                {isEditing ? (
                  <div className="edit-panel">
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <input
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={editHidden}
                        onChange={(e) => setEditHidden(e.target.checked)}
                      />
                      Hidden
                    </label>
                  </div>
                ) : (
                  <div className="position-main">
                    <h3>{pt.name}</h3>
                    <p>{pt.description}</p>
                  </div>
                )}

                <div className="position-meta">
                  <span className={`badge ${pt.hidden ? 'badge-hidden' : 'badge-visible'}`}>
                    {pt.hidden ? 'Hidden' : 'Visible'}
                  </span>
                  <span className="badge badge-qual">Qualified: {pt.num_qualified ?? 0}</span>
                </div>

                <div className="position-actions">
                  {isEditing ? (
                    <>
                      <button type="button" className="action-btn save" onClick={() => saveEdit(pt.id)} disabled={isBusy}>
                        {isBusy ? 'Saving...' : 'Save'}
                      </button>
                      <button type="button" className="action-btn" onClick={cancelEditing} disabled={isBusy}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="action-btn" onClick={() => startEditing(pt)} disabled={isBusy}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className={`action-btn ${pt.hidden ? 'show' : 'hide'}`}
                        onClick={() => toggleHidden(pt)}
                        disabled={isBusy}
                      >
                        {pt.hidden ? 'Unhide' : 'Hide'}
                      </button>
                      <button
                        type="button"
                        className="action-btn delete"
                        onClick={() => deletePositionType(pt)}
                        disabled={isBusy || (pt.num_qualified ?? 0) > 0}
                        title={(pt.num_qualified ?? 0) > 0 ? 'Cannot delete while qualified users exist' : ''}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && !error && total > 0 && (
        <div className="admin-position-pagination">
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
