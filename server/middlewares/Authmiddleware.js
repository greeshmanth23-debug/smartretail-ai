import JWT from 'jsonwebtoken';
import dotenv from 'dotenv';
import User from '../models/user.js';

dotenv.config();

const authMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const token = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : authHeader.trim();

    if (!token) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const decodedToken = JWT.verify(token, process.env.JWT_SECRET);
        if (decodedToken.role !== 'user') {
            return res.status(403).json({ message: 'Forbidden: User access only' });
        }

        const user = await User.findOne({ userid: decodedToken.userid });
        if (!user) {
            return res.status(401).json({ message: 'User no longer exists' });
        }

        if ((user.role || 'user') !== 'user') {
            return res.status(403).json({ message: 'Forbidden: User access only' });
        }

        req.userid = user.userid;
        req.role = user.role || 'user';
        next();
    } catch (err) {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }
};

export default authMiddleware;
