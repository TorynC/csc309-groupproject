import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import client from '../../api/client';
import './Businesses.css';

export default function Businesses() {
    const [businesses, setBusinesses] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [input, setInput] = useState("");
    const [sort, setSort] = useState('');
    const [order, setOrder] = useState("asc");
    const [page, setPage] = useState(1);
    const limit = 10;

    useEffect(() => {
        setLoading(true);
        setError('');
        const params = { page, limit, order };
        if (search) params.keyword = search;
        if (sort) params.sort = sort;

        client.get('/businesses', { params })
        .then(res => {
            setBusinesses(res.data.results);
            setTotal(res.data.count);
        })
        .catch(() => setError('Failed to load businesses.'))
        .finally(() => setLoading(false));
    }, [page, search, sort, order]);

    const totalPages = Math.ceil(total/limit);

    function handleSearch(e) {
        e.preventDefault();
        setPage(1);
        setSearch(input);
    }
    //Parts of the code below was generated using ChatGPT
    return (
        <div className='business-page'>
            <div className='business-header'>
                <h1>Businesses</h1>
                <p>Browse businesses on the platform.</p>
            </div>
            <div className='business-search'>
                <form className='form1' onSubmit={handleSearch}>
                    <input value={input}
                     onChange={e => setInput(e.target.value)}
                     placeholder='Search by name, email, address..'/>
                    <button type='submit'>Search</button>
                </form>

                <div className='sorting-field'>
                    <select value={sort} onChange={e => {setSort(e.target.value); setPage(1);}}>
                        <option value="">Sort by</option>
                        <option value="business_name">Business Name</option>
                        <option value="email">Email</option>
                    </select>
                    <select value={order} onChange={e => {setOrder(e.target.value); setPage(1);}}>
                        <option value="asc">Ascending</option>
                        <option value="desc">Descending</option>
                    </select>
                </div>

            </div>

            {loading && <div>Loading...</div>}
            {error && <div>{error}</div>}

            {!loading && !error && businesses.length === 0 && (
                <div className="biz-status">No businesses found.</div>
            )}

            <div className='grid1'>
                {businesses.map(b => (
                    <div className='business-div' key={b.id}>
                        <Link className='public-business-card' to={`/businesses/${b.id}`}>
                            <div className='avatar1'>
                                {b.business_name?.[0]?.toUpperCase() ?? "B"}
                            </div>
                            <div className='business-info'>
                                <h3>{b.business_name}</h3>
                                <p className='business-address'>{b.postal_address || "Address not listed"}</p>
                                <p className='business-email'>{b.email}</p>
                            </div>
                        </Link>
                    </div>
                ))}
            </div>
            
            {totalPages > 1 && (
                <div className="pagination">
                <button onClick={() => setPage(p => p - 1)} disabled={page === 1}>Prev</button>
                <span>Page {page} of {totalPages}</span>
                <button onClick={() => setPage(p => p + 1)} disabled={page === totalPages}>Next</button>
                </div>
            )}
            

        </div>
    )
}