import express from 'express';
import crypto from 'crypto';
import userModel from '../models/user.js';
import dotenv from 'dotenv';
import JWT from 'jsonwebtoken';
import authMiddleware, { getTokenFromRequest } from '../middlewares/Authmiddleware.js';
import bcrypt from 'bcryptjs';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET;

const userRoutes = express.Router();

const getCookieOptions = () => {
    const isProduction = process.env.NODE_ENV === 'production';
    return {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? 'none' : 'lax',
        maxAge: 60 * 60 * 1000,
        path: '/',
    };
};

userRoutes.post('/signup', async (req, res) => {
    const { username, shopname, mobilenumber = '', email, password } = req.body;
    try {
        const existingUser = await userModel.findOne({ email });
        if (existingUser) {
            return res.status(409).json({ message: 'User already exists' });
        }
        const userid = crypto.randomUUID();
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new userModel({
            userid,
            username,
            shopname,
            mobilenumber,
            email,
            password: hashedPassword,
            role: 'user',
        });
        await newUser.save();
        res.status(201).json({ message: 'success' });
    } catch (err) {
        res.status(500).json({ message: 'Internal server error' });
    }
});

userRoutes.post('/login', async (req, res) => {
    const { email, password } = req.body;

    try {
        const user = await userModel.findOne({ email });

        if (!user) {
            return res.status(200).json({ message: 'notfound', name: null, email: null });
        }

        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(200).json({ message: 'invalidpassword', name: null, email: null, shopname: null, userid: null });
        }

        const userRole = user.role || 'user';
        const token = JWT.sign({ userid: user.userid, role: userRole }, JWT_SECRET, { expiresIn: '1h' });
        res.cookie('token', token, getCookieOptions());

        return res.status(200).json({
            message: 'success',
            name: user.username,
            email: user.email,
            shopname: user.shopname,
            userid: user.userid,
            role: userRole,
        });
    } catch (error) {
        return res.status(500).json({ message: 'Internal server error', name: null, email: null, shopname: null });
    }
});

userRoutes.post('/logout', (req, res) => {
    const options = getCookieOptions();
    res.clearCookie('token', {
        httpOnly: options.httpOnly,
        secure: options.secure,
        sameSite: options.sameSite,
        path: options.path,
    });
    return res.status(200).json({ message: 'Logged out' });
});

userRoutes.get('/me', async (req, res) => {
    const token = getTokenFromRequest(req);
    if (!token) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const decodedToken = JWT.verify(token, JWT_SECRET);
        const user = await userModel.findOne({ userid: decodedToken.userid }).select('-password');
        if (!user) {
            return res.status(401).json({ message: 'User no longer exists' });
        }

        return res.status(200).json({
            userid: user.userid,
            name: user.username,
            email: user.email,
            shopname: user.shopname,
            role: user.role || 'user',
        });
    } catch (error) {
        return res.status(401).json({ message: 'Invalid or expired token' });
    }
});

userRoutes.put('/update', authMiddleware, async (req, res) => {
    const { name, shopname, emailid, pass } = req.body;
    const userid = req.userid;
    try {
        const updateFields = {
            username: name,
            shopname: shopname,
            email: emailid,
        };
        if (typeof pass === 'string' && pass.trim() !== '') {
            updateFields.password = await bcrypt.hash(pass, 10);
        }

        const user = await userModel
            .findOneAndUpdate({ userid }, { $set: updateFields }, { new: true })
            .select('-password');

        res.status(200).json({ message: 'success', user: user });
    } catch (error) {
        res.status(500).json({ message: 'Internal server error', user: null });
    }
});

export default userRoutes;
