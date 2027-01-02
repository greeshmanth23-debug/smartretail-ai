import React, { useContext, useEffect, useRef, useState } from 'react';
import api from '../utils/api';
import userContext from '../context';

const QUICK_PROMPTS = [
    'What items are expiring soon or low on stock?',
    'What is my total sales and estimated profit?',
    'Show all products currently in my inventory',
    'Show my customers and how much each spent',
];

const getWelcomeMessage = (name, shopname) => ({
    sender: 'genie',
    isWelcome: true,
    text: `Hi ${name || 'there'}! I'm Genie, your AI assistant for ${shopname || 'your shop'}.\n\nAsk me anything about your inventory, low stock, expiring items, bills, revenue, profit, or customers — I'll check your live shop data before answering.`,
});

const renderInlineBold = (text) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx}>{part.slice(2, -2)}</strong>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
};

const renderFormattedText = (text) => {
    const lines = String(text || '').split('\n');
    const blocks = [];
    let currentList = [];

    const flushList = (keyPrefix) => {
        if (currentList.length > 0) {
            blocks.push(
                <ul key={`${keyPrefix}-ul`} className="genie-list">
                    {currentList.map((item, idx) => (
                        <li key={idx}>{renderInlineBold(item)}</li>
                    ))}
                </ul>
            );
            currentList = [];
        }
    };

    lines.forEach((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
            currentList.push(trimmed.slice(2).trim());
        } else {
            flushList(idx);
            if (trimmed !== '') {
                blocks.push(
                    <p key={`p-${idx}`} className="genie-paragraph">
                        {renderInlineBold(trimmed)}
                    </p>
                );
            }
        }
    });
    flushList('end');

    return blocks;
};

const Genie = () => {
    const { userid, name, shopname, token, handleLogout } = useContext(userContext);
    const chatStorageKey = userid ? `genie_chat_${userid}` : null;

    const [messages, setMessages] = useState(() => {
        if (chatStorageKey) {
            try {
                const saved = localStorage.getItem(chatStorageKey);
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        return parsed;
                    }
                }
            } catch {
                // ignore malformed storage
            }
        }
        return [getWelcomeMessage(name, shopname)];
    });
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const messagesEndRef = useRef(null);

    useEffect(() => {
        if (chatStorageKey) {
            localStorage.setItem(chatStorageKey, JSON.stringify(messages.slice(-40)));
        }
    }, [messages, chatStorageKey]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, loading]);

    const sendMessage = async (textToSend) => {
        const trimmed = (textToSend ?? input).trim();
        if (!trimmed || loading || !token) return;

        const history = messages
            .filter((msg) => !msg.isWelcome && !msg.isError && msg.text.trim() !== '')
            .slice(-12)
            .map((msg) => ({
                role: msg.sender === 'user' ? 'user' : 'model',
                text: msg.text,
            }));

        setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
        if (textToSend === undefined) {
            setInput('');
        }
        setLoading(true);

        try {
            const response = await api.post(
                '/genie/chat',
                { message: trimmed, history },
                { headers: { authorization: `Bearer ${token}` } }
            );
            setMessages((prev) => [
                ...prev,
                {
                    sender: 'genie',
                    text: response.data?.reply || 'Sorry, I could not generate a reply.',
                },
            ]);
        } catch (error) {
            if (error.response?.status === 401) {
                handleLogout(true);
                return;
            }
            const errMsg =
                error.response?.data?.message ||
                'Unable to reach Genie AI right now. Make sure the backend and AI service are running.';
            setMessages((prev) => [
                ...prev,
                { sender: 'genie', text: errMsg, isError: true },
            ]);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        sendMessage();
    };

    const handleClear = () => {
        setMessages([getWelcomeMessage(name, shopname)]);
    };

    return (
        <div className="genie-page">
            <div className="dashboard-banner genie-banner">
                <div>
                    <h2>Genie AI Assistant</h2>
                    <p>Ask questions about {shopname || 'your store'} using your live inventory, sales, and customer data.</p>
                </div>
                <button
                    type="button"
                    className="btn-back-reports"
                    onClick={handleClear}
                    disabled={loading}
                >
                    Clear Chat
                </button>
            </div>

            <div className="genie-chips">
                {QUICK_PROMPTS.map((prompt) => (
                    <button
                        key={prompt}
                        type="button"
                        className="genie-chip"
                        disabled={loading}
                        onClick={() => sendMessage(prompt)}
                    >
                        {prompt}
                    </button>
                ))}
            </div>

            <div className="genie-chat-card">
                <div className="genie-messages">
                    {messages.map((msg, index) => (
                        <div
                            key={index}
                            className={`genie-msg ${msg.sender === 'user' ? 'genie-msg-user' : 'genie-msg-ai'}`}
                        >
                            <div
                                className={`genie-bubble ${
                                    msg.sender === 'user'
                                        ? 'genie-bubble-user'
                                        : msg.isError
                                        ? 'genie-bubble-error'
                                        : 'genie-bubble-ai'
                                }`}
                            >
                                <span className="genie-sender-label">
                                    {msg.sender === 'user' ? name || 'You' : 'Genie AI'}
                                </span>
                                <div className="genie-rich-text">
                                    {msg.sender === 'user' ? (
                                        <p className="genie-paragraph">{msg.text}</p>
                                    ) : (
                                        renderFormattedText(msg.text)
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}

                    {loading && (
                        <div className="genie-msg genie-msg-ai">
                            <div className="genie-bubble genie-bubble-ai genie-bubble-loading">
                                <span className="genie-sender-label">Genie AI</span>
                                <p className="genie-paragraph">Checking your shop data and thinking...</p>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                <form className="genie-input-bar" onSubmit={handleSubmit}>
                    <input
                        type="text"
                        placeholder="Ask Genie about stock, expiry, sales, profit, or customers..."
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        disabled={loading}
                    />
                    <button
                        type="submit"
                        className="btn-primary-blue"
                        disabled={loading || !input.trim()}
                    >
                        {loading ? 'Sending...' : 'Send'}
                    </button>
                </form>
            </div>
        </div>
    );
};

export default Genie;
