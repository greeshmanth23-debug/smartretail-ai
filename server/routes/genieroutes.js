import express from 'express';
import dotenv from 'dotenv';
import authMiddleware from '../middlewares/Authmiddleware.js';

dotenv.config();

const genieRoutes = express.Router();

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';
const INTERNAL_API_SECRET = process.env.INTERNAL_API_SECRET || '';

genieRoutes.post('/genie/chat', authMiddleware, async (req, res) => {
    try {
        const { message, history } = req.body;
        if (typeof message !== 'string' || message.trim() === '') {
            return res.status(400).json({ message: 'Message is required' });
        }

        const safeHistory = Array.isArray(history)
            ? history
                .filter(
                    (item) =>
                        item &&
                        (item.role === 'user' || item.role === 'model') &&
                        typeof item.text === 'string' &&
                        item.text.trim() !== ''
                )
                .slice(-12)
            : [];

        const headers = { 'Content-Type': 'application/json' };
        if (INTERNAL_API_SECRET) {
            headers['X-Internal-Key'] = INTERNAL_API_SECRET;
        }

        const aiResponse = await fetch(`${AI_SERVICE_URL}/chat`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                userid: req.userid,
                message: message.trim(),
                history: safeHistory,
            }),
        });

        const data = await aiResponse.json();

        if (!aiResponse.ok) {
            return res.status(aiResponse.status).json({
                message: data.detail || 'Genie AI error',
            });
        }

        res.status(200).json({ reply: data.reply });
    } catch (error) {
        console.error('Error connecting to Genie AI service:', error);
        res.status(502).json({ message: 'Genie AI service is unavailable' });
    }
});

genieRoutes.post('/genie/voice-bill', authMiddleware, async (req, res) => {
    try {
        const { audio_base64, mime_type } = req.body;
        if (typeof audio_base64 !== 'string' || audio_base64.trim() === '') {
            return res.status(400).json({ message: 'Audio data is required' });
        }

        const headers = { 'Content-Type': 'application/json' };
        if (INTERNAL_API_SECRET) {
            headers['X-Internal-Key'] = INTERNAL_API_SECRET;
        }

        const aiResponse = await fetch(`${AI_SERVICE_URL}/voice-bill`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                userid: req.userid,
                audio_base64,
                mime_type: typeof mime_type === 'string' && mime_type ? mime_type : 'audio/webm',
            }),
        });

        const data = await aiResponse.json();

        if (!aiResponse.ok) {
            return res.status(aiResponse.status).json({
                message: data.detail || 'Voice billing error',
            });
        }

        res.status(200).json(data);
    } catch (error) {
        console.error('Error processing voice bill:', error);
        res.status(502).json({ message: 'Genie AI service is unavailable' });
    }
});

genieRoutes.post('/genie/voice-learn', authMiddleware, async (req, res) => {
    try {
        const { mappings } = req.body;
        if (!Array.isArray(mappings) || mappings.length === 0) {
            return res.status(400).json({ message: 'Mappings array is required' });
        }

        const headers = { 'Content-Type': 'application/json' };
        if (INTERNAL_API_SECRET) {
            headers['X-Internal-Key'] = INTERNAL_API_SECRET;
        }

        const aiResponse = await fetch(`${AI_SERVICE_URL}/voice-learn`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                userid: req.userid,
                mappings,
            }),
        });

        const data = await aiResponse.json();
        if (!aiResponse.ok) {
            return res.status(aiResponse.status).json({
                message: data.detail || 'Voice learn error',
            });
        }

        res.status(200).json(data);
    } catch (error) {
        console.error('Error saving voice mappings:', error);
        res.status(502).json({ message: 'Genie AI service is unavailable' });
    }
});

genieRoutes.post('/genie/insights', authMiddleware, async (req, res) => {
    try {
        const forceRefresh = Boolean(req.body?.force_refresh);
        const headers = { 'Content-Type': 'application/json' };
        if (INTERNAL_API_SECRET) {
            headers['X-Internal-Key'] = INTERNAL_API_SECRET;
        }

        const aiResponse = await fetch(`${AI_SERVICE_URL}/insights`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                userid: req.userid,
                force_refresh: forceRefresh,
            }),
        });

        const data = await aiResponse.json();
        if (!aiResponse.ok) {
            return res.status(aiResponse.status).json({
                message: data.detail || 'Genie insights error',
            });
        }

        res.status(200).json(data);
    } catch (error) {
        console.error('Error fetching Genie insights:', error);
        res.status(502).json({ message: 'Genie AI service is unavailable' });
    }
});

export default genieRoutes;
