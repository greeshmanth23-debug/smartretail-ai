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
            .select('-password -resetOtpHash -resetOtpExpires -resetOtpAttempts -resetOtpVerified');

        res.status(200).json({ message: 'success', user: user });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: 'Email is already in use', user: null });
        }
        res.status(500).json({ message: 'Internal server error', user: null });
    }
});

const validatePasswordRules = (password) => {
    if (typeof password !== 'string' || password.length === 0) {
        return 'New password is required';
    }
    if (/\s/.test(password)) {
        return 'Password cannot contain spaces';
    }
    if (password.length < 6) {
        return 'Password must be at least 6 characters long';
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        return 'Password must contain at least one letter and one number';
    }
    return null;
};

const getAuthenticatedUserIdIfPresent = (req) => {
    const token = getTokenFromRequest(req);
    if (!token) return null;
    try {
        const decoded = JWT.verify(token, JWT_SECRET);
        return decoded.userid || null;
    } catch {
        return null;
    }
};

userRoutes.post('/forgot-password/send-otp', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ message: 'Please enter a valid email address' });
    }

    try {
        const user = await userModel.findOne({ email });
        if (!user) {
            return res.status(404).json({ message: 'No account found with this email' });
        }

        const loggedInUserId = getAuthenticatedUserIdIfPresent(req);
        if (loggedInUserId && user.userid !== loggedInUserId) {
            return res.status(403).json({ message: 'You can only update your own account password' });
        }

        const emailUser = (process.env.EMAIL_USER || '').trim();
        const emailPass = (process.env.EMAIL_PASS || '').replace(/\s+/g, '');
        if (!emailUser || !emailPass) {
            return res.status(500).json({
                message: 'Email service is not configured. Set EMAIL_USER and EMAIL_PASS in server/.env',
            });
        }

        let nodemailer;
        try {
            ({ default: nodemailer } = await import('nodemailer'));
        } catch {
            return res.status(500).json({
                message: 'nodemailer is not installed in server/. Run: cd server && npm install nodemailer',
            });
        }

        const otp = crypto.randomInt(100000, 1000000).toString();
        const otpHash = await bcrypt.hash(otp, 10);

        user.resetOtpHash = otpHash;
        user.resetOtpExpires = new Date(Date.now() + 10 * 60 * 1000);
        user.resetOtpAttempts = 0;
        user.resetOtpVerified = false;
        await user.save();

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: emailUser,
                pass: emailPass,
            },
        });

        await transporter.sendMail({
            from: `"SmartRetail AI" <${emailUser}>`,
            to: user.email,
            subject: 'SmartRetail AI - Password Reset OTP',
            text: `Your OTP for updating your SmartRetail AI password is: ${otp}\n\nThis OTP expires in 10 minutes. Do not share it with anyone.`,
            html: `<p>Your OTP for updating your <strong>SmartRetail AI</strong> password is:</p><h2 style="letter-spacing:4px;">${otp}</h2><p>This OTP expires in 10 minutes. Do not share it with anyone.</p>`,
        });

        return res.status(200).json({ message: 'OTP sent to your email address' });
    } catch (error) {
        console.error('Error sending OTP:', error);
        return res.status(500).json({ message: 'Failed to send OTP email' });
    }
});

userRoutes.post('/forgot-password/verify-otp', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';

    if (!email || !otp) {
        return res.status(400).json({ message: 'Email and OTP are required' });
    }

    try {
        const user = await userModel.findOne({ email });
        if (!user || !user.resetOtpHash || !user.resetOtpExpires) {
            return res.status(400).json({ message: 'No active OTP found. Please request a new OTP.' });
        }

        const loggedInUserId = getAuthenticatedUserIdIfPresent(req);
        if (loggedInUserId && user.userid !== loggedInUserId) {
            return res.status(403).json({ message: 'You can only verify OTP for your own account' });
        }

        if (user.resetOtpAttempts >= 5) {
            user.resetOtpHash = null;
            user.resetOtpExpires = null;
            user.resetOtpVerified = false;
            await user.save();
            return res.status(429).json({ message: 'Too many wrong attempts. Please request a new OTP.' });
        }

        if (new Date() > new Date(user.resetOtpExpires)) {
            user.resetOtpHash = null;
            user.resetOtpExpires = null;
            user.resetOtpVerified = false;
            await user.save();
            return res.status(400).json({ message: 'OTP has expired. Please request a new OTP.' });
        }

        const isOtpMatch = await bcrypt.compare(otp, user.resetOtpHash);
        if (!isOtpMatch) {
            user.resetOtpAttempts = (user.resetOtpAttempts || 0) + 1;
            await user.save();
            return res.status(400).json({ message: 'Invalid OTP. Please check and try again.' });
        }

        user.resetOtpVerified = true;
        await user.save();

        const resetToken = JWT.sign(
            { userid: user.userid, purpose: 'password_reset' },
            JWT_SECRET,
            { expiresIn: '10m' }
        );

        return res.status(200).json({
            message: 'OTP verified successfully',
            resetToken,
        });
    } catch (error) {
        console.error('Error verifying OTP:', error);
        return res.status(500).json({ message: 'Failed to verify OTP' });
    }
});

userRoutes.post('/forgot-password/reset', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const newPassword = req.body?.newPassword;
    const resetToken = req.body?.resetToken;

    const passwordError = validatePasswordRules(newPassword);
    if (passwordError) {
        return res.status(400).json({ message: passwordError });
    }

    if (!email || !resetToken) {
        return res.status(400).json({ message: 'Please verify your OTP first' });
    }

    try {
        const decoded = JWT.verify(resetToken, JWT_SECRET);
        if (decoded.purpose !== 'password_reset' || !decoded.userid) {
            return res.status(403).json({ message: 'Invalid password reset verification' });
        }

        const user = await userModel.findOne({ userid: decoded.userid, email });
        if (!user || !user.resetOtpVerified) {
            return res.status(403).json({ message: 'OTP verification required before updating password' });
        }

        if (user.resetOtpExpires && new Date() > new Date(user.resetOtpExpires)) {
            user.resetOtpHash = null;
            user.resetOtpExpires = null;
            user.resetOtpVerified = false;
            await user.save();
            return res.status(400).json({ message: 'Verification expired. Please request a new OTP.' });
        }

        user.password = await bcrypt.hash(newPassword, 10);
        user.resetOtpHash = null;
        user.resetOtpExpires = null;
        user.resetOtpAttempts = 0;
        user.resetOtpVerified = false;
        await user.save();

        return res.status(200).json({ message: 'Password updated successfully' });
    } catch (error) {
        if (error.name === 'TokenExpiredError' || error.name === 'JsonWebTokenError') {
            return res.status(401).json({ message: 'OTP session expired. Please request a new OTP.' });
        }
        console.error('Error resetting password:', error);
        return res.status(500).json({ message: 'Failed to update password' });
    }
});

export default userRoutes;
