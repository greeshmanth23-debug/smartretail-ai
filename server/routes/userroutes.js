import express from 'express';
import userModel from '../models/user.js';

const userRoutes = express.Router();


userRoutes.post('/signup', async (req, res) => {
    const { username, shopname, email, password } = req.body;
    try {
        const existingUser = await userModel.findOne({ email });
        if (existingUser) {
            return res.status(409).json({ message: 'User already exists' });
        }
        const userid = new Date().getTime().toString();
        const newUser = new userModel({ userid, username, shopname, email, password });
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

        if (user.password !== password) {
            return res.status(200).json({ message: 'invalidpassword', name: null, email: null, shopname: null, userid: null });
        }

        return res.status(200).json({ message: 'success', name: user.username, email: user.email, shopname: user.shopname, userid: user.userid, password: user.password });
    } catch (error) {
        return res.status(500).json({ message: 'Internal server error', name: null, email: null, shopname: null });
    }
});
userRoutes.put('/update', async (req, res) => {
    const { userid, name, shopname, emailid, pass } = req.body;
    try {
        const user = await userModel.findOneAndUpdate({ userid }, { $set: { username: name, shopname: shopname, email: emailid, password: pass } }, { new: true });
        res.status(200).json({ message: 'success', user: user });
    } catch (error) {
        res.status(500).json({ message: 'Internal server error', user: null });
    }
});


export default userRoutes;