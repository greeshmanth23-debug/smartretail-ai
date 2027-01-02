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
    text: `Hi ${name || 'there'}! I'm Genie, your AI assistant for ${shopname || 'your shop'}.\n\nAsk me anything about your inventory, low stock, expiring items, bills, revenue, profit, or customers — I'll check your live shop data before answering.`,
});

const Genie = () => {
    const { name, shopname, token, handleLogout } = useContext(userContext);
    const [messages, setMessages] = useState(() => [getWelcomeMessage(name, shopname)]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const messagesEndRef = useRef(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, loading]);

    const sendMessage = async (textToSend) => {
        const trimmed = (textToSend ?? input).trim();
        if (!trimmed || loading || !token) return;

        setMessages((prev) => [...prev, { sender: 'user', text: trimmed }]);
        if (textToSend === undefined) {
            setInput('');
        }
        setLoading(true);

        try {
            const response = await api.post(
                '/genie/chat',
                { message: trimmed },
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
                                <p className="genie-bubble-text">{msg.text}</p>
                            </div>
                        </div>
                    ))}

                    {loading && (
                        <div className="genie-msg genie-msg-ai">
                            <div className="genie-bubble genie-bubble-ai genie-bubble-loading">
                                <span className="genie-sender-label">Genie AI</span>
                                <p className="genie-bubble-text">Checking your shop data and thinking...</p>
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
