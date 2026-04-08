import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { io } from "socket.io-client";
import client from "../../api/client";
import './Negotiation.css';

// Parts of the code, including the logic for sending messages and the chat window were generated using ChatGPT.
export default function Negotiation() {
    const [negotiation, setNegotiation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [deciding, setDeciding] = useState(false);
    const [timeLeft, setTimeLeft] = useState(null);
    const [messages, setMessages] = useState([]);
    const [draftMessage, setDraftMessage] = useState('');
    const [chatError, setChatError] = useState('');

    const timerRef = useRef(null);
    const pollRef = useRef(null);
    const socketRef = useRef(null);
    const previousSnapshotRef = useRef(null);
    const messagesEndRef = useRef(null);
    const expiryNoticeSentRef = useRef(false);
    const currentNegotiationIdRef = useRef(null);

    const navigate = useNavigate();
    const role = localStorage.getItem('role');

    useEffect(() => {
        if (role !== 'regular' && role !== 'business') {
            navigate('/');
            return;
        }
        fetchNegotiation();

        return () => {
            clearInterval(timerRef.current);
            clearInterval(pollRef.current);
            if (socketRef.current) {
                socketRef.current.disconnect();
                socketRef.current = null;
            }
        };
    }, [navigate, role]);

    useEffect(() => {
        if (!negotiation) return;
        updateTimer();
        clearInterval(timerRef.current);
        timerRef.current = setInterval(updateTimer, 1000);
        if (socketRef.current && negotiation && negotiation.id) {
            socketRef.current.emit('negotiation:join', { negotiation_id: negotiation.id });
        }
        return () => clearInterval(timerRef.current);
    }, [negotiation]);

    useEffect(() => {
        clearInterval(pollRef.current);
        if (!negotiation) return;

        pollRef.current = setInterval(() => {
            fetchNegotiation(true);
        }, 10000);

        return () => clearInterval(pollRef.current);
    }, [negotiation]);

    useEffect(() => {
        if (!negotiation) {
            if (socketRef.current) {
                socketRef.current.disconnect();
                socketRef.current = null;
            }
            return;
        }

        const token = localStorage.getItem('token');
        if (!token) return;

        const baseURL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000'
        const socket = io(baseURL, {
            transports: ['websocket'],
            auth: { token },
        });
        socketRef.current = socket;
        socket.on('connect', () => {
            if (negotiation && negotiation.id) {
                socket.emit('negotiation:join', { negotiation_id: negotiation.id });
            }
        });

        socket.on('negotiation:message', (payload) => {
            console.log("message emitted");
            if (!payload || payload.negotiation_id !== negotiation.id) return;

            setMessages((prev) => ([
                ...prev,
                {
                    id: `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`,
                    type: 'chat',
                    text: payload.text,
                    senderRole: payload.sender?.role || 'unknown',
                    mine: payload.sender?.role === role,
                    createdAt: payload.createdAt || new Date().toISOString(),
                }
            ]));
        });

        socket.on('negotiation:error', (payload) => {
            setChatError(payload?.message || 'Unable to send message right now.');
        });

        return () => {
            socket.disconnect();
            if (socketRef.current === socket) {
                socketRef.current = null;
            }
        };
    }, [negotiation, role]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    useEffect(() => {
        const handler = (e) => {
            if (!negotiation) return;
            if (!timeLeft || timeLeft <= 0) return;
            e.preventDefault();
            e.returnValue = '';
        };

        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [negotiation, timeLeft]);

    function addSystemMessage(text) {
        setMessages((prev) => ([
            ...prev,
            {
                id: `sys-${Date.now()}-${Math.random().toString(16).slice(2)}`,
                type: 'system',
                text,
                createdAt: new Date().toISOString(),
            }
        ]));
    }

    function syncNegotiation(nextNegotiation) {
        if (currentNegotiationIdRef.current !== nextNegotiation.id) {
            currentNegotiationIdRef.current = nextNegotiation.id;
            expiryNoticeSentRef.current = false;
        }

        const previous = previousSnapshotRef.current;
        if (previous) {
            if (previous.job.updatedAt !== nextNegotiation.job.updatedAt) {
                addSystemMessage('Job posting details changed. Any previous acceptances may have been reset.');
            }

            if (previous.decisions.candidate !== nextNegotiation.decisions.candidate) {
                const nextValue = nextNegotiation.decisions.candidate;
                if (nextValue === 'accept') addSystemMessage('Candidate accepted the negotiation.');
                else if (nextValue === 'decline') addSystemMessage('Candidate declined the negotiation.');
                else addSystemMessage('Candidate decision was reset.');
            }

            if (previous.decisions.business !== nextNegotiation.decisions.business) {
                const nextValue = nextNegotiation.decisions.business;
                if (nextValue === 'accept') addSystemMessage('Business accepted the negotiation.');
                else if (nextValue === 'decline') addSystemMessage('Business declined the negotiation.');
                else addSystemMessage('Business decision was reset.');
            }
        }

        previousSnapshotRef.current = {
            decisions: { ...nextNegotiation.decisions },
            job: { updatedAt: nextNegotiation.job.updatedAt }
        };

        setNegotiation(nextNegotiation);
    }

    function updateTimer() {
        if (!negotiation?.expiresAt) return;

        const remaining = new Date(negotiation.expiresAt) - new Date();
        if (remaining <= 0) {
            setTimeLeft(null);
            clearInterval(timerRef.current);
            if (!expiryNoticeSentRef.current) {
                addSystemMessage('Negotiation window has expired.');
                expiryNoticeSentRef.current = true;
            }
            fetchNegotiation(true);
        } else {
            setTimeLeft(remaining);
        }
    }

    async function fetchNegotiation(silent = false) {
        try {
            if (!silent) setError('');
            const res = await client.get('/negotiations/me');
            syncNegotiation(res.data);
            if (!silent) {
                const notice = 'Negotiation room opened. Messages are temporary and may disappear after refresh.';
                setMessages((prev) => {
                    if (prev.some(m => m.type === 'system' && m.text === notice)) return prev;
                    if (prev.length === 0) {
                        return [
                            ...prev,
                            {
                                id: `sys-${Date.now()}-${Math.random().toString(16).slice(2)}`,
                                type: 'system',
                                text: notice,
                                createdAt: new Date().toISOString(),
                            }
                        ];
                    }
                    return prev;
                });
            }
        } catch (err) {
            if (err.response?.status === 404) {
                setNegotiation(null);
                setError('No active negotiation found.');
            } else if (!silent) {
                setError('Failed to load negotiation.');
            }
        } finally {
            setLoading(false);
        }
    }

    async function handleDecision(decision) {
        if (decision === 'decline' && !window.confirm('Decline this negotiation? This ends the negotiation immediately.')) {
            return;
        }

        setDeciding(true);
        try {
            const res = await client.patch('/negotiations/me/decision', {
                decision,
                negotiation_id: negotiation.id
            });

            setNegotiation((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    status: res.data.status || prev.status,
                    decisions: {
                        ...prev.decisions,
                        ...res.data.decisions,
                    },
                    updatedAt: res.data.updatedAt || prev.updatedAt,
                };
            });

            addSystemMessage(decision === 'accept' ? 'You accepted the negotiation.' : 'You declined the negotiation.');
            await fetchNegotiation(true);
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to submit decision.');
        } finally {
            setDeciding(false);
        }
    }

    function sendMessage() {
        const trimmed = draftMessage.trim();
        if (!trimmed || !negotiation || !socketRef.current) return;

        setChatError('');
        socketRef.current.emit('negotiation:message', {
            negotiation_id: negotiation.id,
            text: trimmed,
        });
        setDraftMessage('');
    }

    function formatCountdown(ms) {
        const total = Math.floor(ms / 1000);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    function formatDateTime(iso) {
        return new Date(iso).toLocaleString([], {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    }

    if (loading) return <div className="neg-status">Loading...</div>;
    if (error) return (
        <div className="neg-status">
            <p className="neg-error">{error}</p>
            <Link to={role === 'regular' ? '/user/interests' : '/business/jobs'} className="neg-back">
                ← Go back
            </Link>
        </div>
    );

    const { decisions, job, user } = negotiation;
    const myDecision = role === 'regular' ? decisions.candidate : decisions.business;
    const theirDecision = role === 'regular' ? decisions.business : decisions.candidate;
    const expired = timeLeft === null || new Date(negotiation.expiresAt) <= new Date();
    const bothAccepted = decisions.candidate === 'accept' && decisions.business === 'accept';
    const declined = decisions.candidate === 'decline' || decisions.business === 'decline';
    const locked = expired || bothAccepted || declined;

    const theirName = role === 'regular'
        ? job.business.business_name
        : `${user.first_name} ${user.last_name}`;

    function decisionLabel(value) {
        if (value === 'accept') return 'Accepted';
        if (value === 'decline') return 'Declined';
        return 'Pending';
    }

    return (
        <div className="neg-page"> 
            <div className="neg-card">
                <div className="neg-top">
                    <div>
                        <h1>{job.position_type.name}</h1>
                        <p className="neg-subtitle">With {theirName}</p>
                    </div>
                    {!expired && !bothAccepted && !declined && (
                        <div className={`neg-timer ${timeLeft < 60000 ? 'urgent' : ''}`}>
                            <span className="neg-timer-label">Expires in</span>
                            <span className="neg-timer-value">{formatCountdown(timeLeft)}</span>
                        </div>
                    )}
                    {expired && <span className="neg-expired-badge">Expired</span>}
                    {bothAccepted && <span className="neg-accepted-badge">Accepted</span>}
                    {declined && <span className="neg-declined-badge">Declined</span>}
                </div>

                <div className="neg-details">
                    <div className="neg-detail-item">
                        <span className="neg-label">Salary</span>
                        <span>${job.salary_min}–${job.salary_max}/hr</span>
                    </div>
                    <div className="neg-detail-item">
                        <span className="neg-label">Start</span>
                        <span>{formatDateTime(job.start_time)}</span>
                    </div>
                    <div className="neg-detail-item">
                        <span className="neg-label">End</span>
                        <span>{formatDateTime(job.end_time)}</span>
                    </div>
                </div>

                <div className="neg-decision-grid">
                    <div className={`neg-decision-card ${myDecision === 'accept' ? 'accept' : myDecision === 'decline' ? 'decline' : ''}`}>
                        <span className="neg-label">Your decision</span>
                        <strong>{decisionLabel(myDecision)}</strong>
                    </div>
                    <div className={`neg-decision-card ${theirDecision === 'accept' ? 'accept' : theirDecision === 'decline' ? 'decline' : ''}`}>
                        <span className="neg-label">Their decision</span>
                        <strong>{decisionLabel(theirDecision)}</strong>
                    </div>
                </div>

                {!locked && (
                    <div className="neg-actions">
                        <button className="neg-btn accept" onClick={() => handleDecision('accept')} disabled={deciding}>
                            {deciding ? 'Submitting...' : 'Accept'}
                        </button>
                        <button className="neg-btn decline" onClick={() => handleDecision('decline')} disabled={deciding}>
                            {deciding ? 'Submitting...' : 'Reject'}
                        </button>
                    </div>
                )}

                <div className="neg-messages-card">
                    <h2>Negotiation Messages</h2>

                    <div className="neg-messages-list">
                        {messages.length === 0 && (
                            <p className="neg-no-messages">No messages yet.</p>
                        )}

                        {messages.map((message) => (
                            <div
                                key={message.id}
                                className={`neg-message ${message.type === 'system' ? 'system' : message.mine ? 'mine' : 'theirs'}`}
                            >
                                {message.type === 'chat' && (
                                    <span className="neg-message-author">
                                        {message.mine ? 'You' : theirName}
                                    </span>
                                )}
                                <p>{message.text}</p>
                                <span className="neg-message-time">{formatDateTime(message.createdAt)}</span>
                            </div>
                        ))}
                        <div ref={messagesEndRef} />
                    </div>

                    {chatError && <p className="neg-error-inline">{chatError}</p>}

                    <div className="neg-message-compose">
                        <textarea
                            value={draftMessage}
                            onChange={(e) => setDraftMessage(e.target.value)}
                            placeholder="Type a message..."
                            rows={3}
                            disabled={locked}
                        />
                        <button type="button" onClick={sendMessage} disabled={locked || !draftMessage.trim()}>
                            Send
                        </button>
                    </div>
                </div>

                {locked && (
                    <div className="neg-finished-note">
                        This negotiation is no longer active.
                    </div>
                )}
            </div>
        </div>
    )
}