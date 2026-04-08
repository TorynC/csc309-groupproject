import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import client from '../../api/client';
import './BusinessJobs.css';

const DEFAULT_FORM = {
  position_type_id: '',
  salary_min: '',
  salary_max: '',
  start_time: '',
  end_time: '',
  note: '',
};

export default function BusinessJobs() {
  const navigate = useNavigate();

  const [jobs, setJobs] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilters, setStatusFilters] = useState(['open', 'filled']);
  const [positionTypes, setPositionTypes] = useState([]);
  const [positionTypeIdFilter, setPositionTypeIdFilter] = useState('');
  const [salaryMinFilter, setSalaryMinFilter] = useState('');
  const [salaryMaxFilter, setSalaryMaxFilter] = useState('');
  const [startTimeFilter, setStartTimeFilter] = useState('');
  const [endTimeFilter, setEndTimeFilter] = useState('');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingJobId, setEditingJobId] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [deleteLoadingId, setDeleteLoadingId] = useState(null);

  const statusOptions = ['open', 'filled', 'expired', 'canceled', 'completed'];

  const limit = 10;

  useEffect(() => {
    const role = localStorage.getItem('role');
    if (role !== 'business') {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadPositionTypes() {
      try {
        const res = await client.get('/position-types');
        if (cancelled) return;
        setPositionTypes(res.data.results || []);
      } catch {
        if (cancelled) return;
        setPositionTypes([]);
      }
    }

    loadPositionTypes();

    return () => {
      cancelled = true;
    };
  }, []);

  async function fetchBusinessJobs() {
    setLoading(true);
    setError('');

    try {
      const params = {
        page,
        limit,
        status: statusFilters,
        ...(positionTypeIdFilter && { position_type_id: positionTypeIdFilter }),
        ...(salaryMinFilter !== '' && { salary_min: salaryMinFilter }),
        ...(salaryMaxFilter !== '' && { salary_max: salaryMaxFilter }),
        ...(startTimeFilter && { start_time: new Date(startTimeFilter).toISOString() }),
        ...(endTimeFilter && { end_time: new Date(endTimeFilter).toISOString() }),
      };

      const res = await client.get('/businesses/me/jobs', { params });
      setJobs(res.data.results || []);
      setTotal(res.data.count || 0);
    } catch (err) {
      if (err.response?.status === 403) {
        navigate('/');
        return;
      }
      setError(err.response?.data?.error || 'Failed to load jobs.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBusinessJobs();
  }, [
    page,
    positionTypeIdFilter,
    salaryMinFilter,
    salaryMaxFilter,
    startTimeFilter,
    endTimeFilter,
    navigate,
    JSON.stringify(statusFilters),
  ]);

  const totalPages = useMemo(() => {
    const pages = Math.ceil(total / limit);
    return pages > 0 ? pages : 1;
  }, [total]);

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-CA', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatDateTimeInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60000);
    return local.toISOString().slice(0, 16);
  }

  function toIsoOrEmpty(value) {
    if (!value) return '';
    return new Date(value).toISOString();
  }

  function formatWorker(worker) {
    if (!worker) return 'Unfilled';
    const fullName = `${worker.first_name || ''} ${worker.last_name || ''}`.trim();
    return fullName || `User #${worker.id}`;
  }

  function toggleStatus(statusValue) {
    setStatusFilters((prev) => {
      if (prev.includes(statusValue)) {
        return prev.filter((s) => s !== statusValue);
      }

      return [...prev, statusValue];
    });

    setPage(1);
  }

  function openCreateForm() {
    setEditingJobId(null);
    setForm(DEFAULT_FORM);
    setFormError('');
    setFormSuccess('');
    setShowCreateForm(true);
  }

  function openEditForm(job) {
    setShowCreateForm(false);
    setEditingJobId(job.id);
    setFormSuccess('');
    setFormError('');

    setForm({
      position_type_id: String(job.position_type?.id || ''),
      salary_min: String(job.salary_min ?? ''),
      salary_max: String(job.salary_max ?? ''),
      start_time: formatDateTimeInput(job.start_time),
      end_time: formatDateTimeInput(job.end_time),
      note: job.note || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeForms() {
    setShowCreateForm(false);
    setEditingJobId(null);
    setForm(DEFAULT_FORM);
    setFormError('');
  }

  function handleFormChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function validateForm(isEditing) {
    if (!isEditing && !form.position_type_id) {
      return 'Choose a position type.';
    }

    if (form.salary_min === '' || form.salary_max === '') {
      return 'Salary minimum and maximum are required.';
    }

    if (!form.start_time || !form.end_time) {
      return 'Start time and end time are required.';
    }

    if (Number(form.salary_min) < 0 || Number(form.salary_max) < 0) {
      return 'Salary values must be at least 0.';
    }
    if (Number(form.salary_max) < Number(form.salary_min)) {
      return 'Maximum salary must be greater than or equal to minimum salary.';
    }

    if (new Date(form.end_time) <= new Date(form.start_time)) {
      return 'End time must be after start time.';
    }

    return '';
  }

  async function handleCreateJob(e) {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const validationError = validateForm(false);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormLoading(true);
    try {
      await client.post('/businesses/me/jobs', {
        position_type_id: Number(form.position_type_id),
        salary_min: Number(form.salary_min),
        salary_max: Number(form.salary_max),
        start_time: toIsoOrEmpty(form.start_time),
        end_time: toIsoOrEmpty(form.end_time),
        note: form.note,
      });

      setFormSuccess('Job posting created.');
      setShowCreateForm(false);
      setForm(DEFAULT_FORM);

      setPage(1);

      await fetchBusinessJobs();

    } catch (err) {
      if (err.response?.status === 403) {
        setFormError('Business must be verified before creating job postings.');
      } else {
        setFormError(err.response?.data?.error || 'Failed to create job posting.');
      }

    } finally {
      setFormLoading(false);
    }
  }

  async function handleEditJob(e) {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const validationError = validateForm(true);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormLoading(true);
    try {
      await client.patch(`/businesses/me/jobs/${editingJobId}`, {
        salary_min: Number(form.salary_min),
        salary_max: Number(form.salary_max),
        start_time: toIsoOrEmpty(form.start_time),
        end_time: toIsoOrEmpty(form.end_time),
        note: form.note,
      });

      setFormSuccess(`Job #${editingJobId} updated.`);
      setEditingJobId(null);
      setForm(DEFAULT_FORM);

      await fetchBusinessJobs();

    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to update job posting.');
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDeleteJob(jobId) {
    const confirmed = window.confirm(
      `Delete job #${jobId}? This cannot be undone.`
    );
    if (!confirmed) return;

    setFormSuccess('');
    setFormError('');
    setDeleteLoadingId(jobId);

    try {
      await client.delete(`/businesses/me/jobs/${jobId}`);
      setFormSuccess(`Job #${jobId} deleted.`);

      if (jobs.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      } else {
        await fetchBusinessJobs();
      }

    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete job posting.');
    } finally {
      setDeleteLoadingId(null);
    }
  }

  function canEditOrDelete(job) {
    return job.status === 'open' || job.status === 'expired';
  }

  // ChatGPT was used to help structure the page layout
  return (
    <div className="business-jobs-page">
      <div className="business-jobs-header">
        <div>
          <h1>Manage Job Postings</h1>
          <p className="business-jobs-subtitle">
            Create, update, and monitor jobs posted by your business.
          </p>
        </div>
        <button type="button" className="business-primary-btn" onClick={openCreateForm}>
          Create Job
        </button>
      </div>

      {formSuccess && <div className="business-jobs-success">{formSuccess}</div>}
      {error && <div className="business-jobs-error">{error}</div>}

      {showCreateForm && (
        <div className="business-job-form-card">
          <div className="business-job-form-header">
            <h2>Create Job Posting</h2>
            <button type="button" className="business-secondary-btn" onClick={closeForms}>
              Cancel
            </button>
          </div>

          {formError && <div className="business-jobs-error">{formError}</div>}

          <form className="business-job-form" onSubmit={handleCreateJob}>
            <label>
              Position Type
              <select
                name="position_type_id"
                value={form.position_type_id}
                onChange={handleFormChange}
                required
              >
                <option value="">Select a position type</option>
                {positionTypes.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Minimum Hourly Rate
              <input
                type="number"
                min="0"
                step="0.01"
                name="salary_min"
                value={form.salary_min}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              Maximum Hourly Rate
              <input
                type="number"
                min="0"
                step="0.01"
                name="salary_max"
                value={form.salary_max}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              Start Time
              <input
                type="datetime-local"
                name="start_time"
                value={form.start_time}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              End Time
              <input
                type="datetime-local"
                name="end_time"
                value={form.end_time}
                onChange={handleFormChange}
                required
              />
            </label>

            <label className="business-job-form-full">
              Note
              <textarea
                name="note"
                value={form.note}
                onChange={handleFormChange}
                rows="4"
                placeholder="Optional note or description"
              />
            </label>

            <div className="business-job-form-actions business-job-form-full">
              <button type="submit" className="business-primary-btn" disabled={formLoading}>
                {formLoading ? 'Creating...' : 'Create Job'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingJobId !== null && (
        <div className="business-job-form-card">
          <div className="business-job-form-header">
            <h2>Edit Job #{editingJobId}</h2>
            <button type="button" className="business-secondary-btn" onClick={closeForms}>
              Cancel
            </button>
          </div>

          <div className="business-inline-note">
            Position type cannot be changed after creation in this form.
          </div>

          {formError && <div className="business-jobs-error">{formError}</div>}

          <form className="business-job-form" onSubmit={handleEditJob}>
            <label>
              Minimum Hourly Rate
              <input
                type="number"
                min="0"
                step="0.01"
                name="salary_min"
                value={form.salary_min}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              Maximum Hourly Rate
              <input
                type="number"
                min="0"
                step="0.01"
                name="salary_max"
                value={form.salary_max}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              Start Time
              <input
                type="datetime-local"
                name="start_time"
                value={form.start_time}
                onChange={handleFormChange}
                required
              />
            </label>

            <label>
              End Time
              <input
                type="datetime-local"
                name="end_time"
                value={form.end_time}
                onChange={handleFormChange}
                required
              />
            </label>

            <label className="business-job-form-full">
              Note
              <textarea
                name="note"
                value={form.note}
                onChange={handleFormChange}
                rows="4"
              />
            </label>

            <div className="business-job-form-actions business-job-form-full">
              <button type="submit" className="business-primary-btn" disabled={formLoading}>
                {formLoading ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="business-job-controls">
        <div className="business-time-filters">
          <div className="business-time-filters-row">
            <div className="business-time-filter-group">
              <p className="business-time-filter-label">Start after</p>
              <input
                type="datetime-local"
                value={startTimeFilter}
                onChange={(e) => {
                  setStartTimeFilter(e.target.value);
                  setPage(1);
                }}
                title="Start time after"
              />
            </div>

            <div className="business-time-filter-group">
              <p className="business-time-filter-label">End before</p>
              <input
                type="datetime-local"
                value={endTimeFilter}
                onChange={(e) => {
                  setEndTimeFilter(e.target.value);
                  setPage(1);
                }}
                title="End time before"
              />
            </div>
          </div>
        </div>

        <div className="business-status-filters">
          {statusOptions.map((statusValue) => (
            <label key={statusValue} className="status-checkbox-label">
              <input
                type="checkbox"
                checked={statusFilters.includes(statusValue)}
                onChange={() => toggleStatus(statusValue)}
              />
              {statusValue}
            </label>
          ))}
        </div>

        <select
          value={positionTypeIdFilter}
          onChange={(e) => {
            setPositionTypeIdFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Position Types</option>
          {positionTypes.map((pt) => (
            <option key={pt.id} value={pt.id}>
              {pt.name}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="Min salary"
          value={salaryMinFilter}
          onChange={(e) => {
            setSalaryMinFilter(e.target.value);
            setPage(1);
          }}
        />

        <input
          type="number"
          min="0"
          step="0.01"
          placeholder="Max salary"
          value={salaryMaxFilter}
          onChange={(e) => {
            setSalaryMaxFilter(e.target.value);
            setPage(1);
          }}
        />

        {/* <button type="button" className="business-reset-filters-btn" onClick={resetFilters}>
          Reset
        </button> */}
      </div>

      {loading && <div className="business-jobs-status">Loading...</div>}
      {!loading && !error && jobs.length === 0 && (
        <div className="business-jobs-status">No jobs found for the selected filters.</div>
      )}

      <div className="business-jobs-list">
        {jobs.map((job) => (
          <div key={job.id} className="business-job-card">
            <div className="business-job-card-top">
              <div>
                <h3>{job.position_type.name}</h3>
                <p className="business-job-id">Job #{job.id}</p>
              </div>
              <div className="business-job-salary">
                ${job.salary_min}-${job.salary_max}/hr
              </div>
            </div>

            <div className="business-job-card-bottom">
              <span>{formatDate(job.start_time)}</span>
              <span>
                {formatTime(job.start_time)} - {formatTime(job.end_time)}
              </span>
              <span className={`business-job-status-badge status-${job.status}`}>
                {job.status}
              </span>
              <span className="business-worker-badge">Worker: {formatWorker(job.worker)}</span>
            </div>

            <div className="business-job-actions">
              <Link to={`/business/jobs/${job.id}`} className="business-link-btn">
                View Details
              </Link>

              <button
                type="button"
                className="business-secondary-btn"
                disabled={!canEditOrDelete(job)}
                title={
                  canEditOrDelete(job)
                    ? 'Edit this job'
                    : 'Only open or expired jobs can be edited'
                }
                onClick={() => openEditForm(job)}
              >
                Edit
              </button>

              <button
                type="button"
                className="business-danger-btn"
                disabled={!canEditOrDelete(job) || deleteLoadingId === job.id}
                title={
                  canEditOrDelete(job)
                    ? 'Delete this job'
                    : 'Only open or expired jobs can be deleted'
                }
                onClick={() => handleDeleteJob(job.id)}
              >
                {deleteLoadingId === job.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>

            {!canEditOrDelete(job) && (
              <div className="business-inline-note">
                This job cannot be edited or deleted because its current state is{' '}
                <strong>{job.status}</strong>.
              </div>
            )}
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="business-job-pagination">
          <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page === 1}>
            Previous
          </button>
          <span>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={page === totalPages}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}