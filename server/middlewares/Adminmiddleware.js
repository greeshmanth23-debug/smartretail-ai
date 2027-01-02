import JWT from 'jsonwebtoken';
import dotenv from 'dotenv';
import User from '../models/user.js';
import { getTokenFromRequest } from './Authmiddleware.js';

dotenv.config();

const adminMiddleware = async (req, res, next) => {
    const token = getTokenFromRequest(req);
    if (!token) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const decodedToken = JWT.verify(token, process.env.JWT_SECRET);
        if (decodedToken.role !== 'admin') {
            return res.status(403).json({ message: 'Forbidden: Admin access only' });
        }

        const admin = await User.findOne({ userid: decodedToken.userid });
        if (!admin) {
            return res.status(401).json({ message: 'Admin user no longer exists' });
        }

        if (admin.role !== 'admin') {
            return res.status(403).json({ message: 'Forbidden: Admin access only' });
        }

        req.userid = admin.userid;
        req.role = admin.role;
        next();
    } catch (err) {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }
};

export default adminMiddleware;
