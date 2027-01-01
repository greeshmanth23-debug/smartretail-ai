import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import User from '../models/user.js';
import Product from '../models/product.js';
import Customer from '../models/customer.js';
import Bill from '../models/bill.js';
import adminMiddleware from '../middlewares/Adminmiddleware.js';

const adminRoutes = express.Router();




adminRoutes.get('/admin/users', adminMiddleware, async (req, res) => {
    try {
        const users = await User.find();
        const userList = [];

        for (const user of users) {
            if (user.role === 'admin') {
                continue;
            }

            const bills = await Bill.find({ userid: user.userid });
            let totalSales = 0;

            for (const bill of bills) {
                totalSales += Number(bill.total) || 0;
            }

            userList.push({
                userid: user.userid,
                name: user.username,
                shopname: user.shopname,
                mobilenumber: user.mobilenumber || '',
                email: user.email,
                role: user.role || 'user',
                totalSales: totalSales,
            });
        }

        res.status(200).json(userList);
    } catch (error) {
        console.error('Error fetching admin users:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

adminRoutes.delete('/admin/users/:userid', adminMiddleware, async (req, res) => {
    try {
        const { userid } = req.params;
        const user = await User.findOne({ userid: userid });

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        if (user.role === 'admin') {
            return res.status(400).json({ message: 'Cannot delete admin user' });
        }

        await Product.deleteMany({ userid: userid });
        await Customer.deleteMany({ userid: userid });
        await Bill.deleteMany({ userid: userid });
        await User.deleteOne({ userid: userid });

        res.status(200).json({ message: 'User and all related data deleted successfully' });
    } catch (error) {
        console.error('Error deleting user and related data:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

export default adminRoutes;
