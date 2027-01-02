import express from 'express';
import mongoose from 'mongoose';
import Bill from '../models/bill.js';
import Product from '../models/product.js';
import customerModel from '../models/customer.js';
import authMiddleware from '../middlewares/Authmiddleware.js';

const analyticsRoutes = express.Router();

// Get sales data for dashboard
analyticsRoutes.get('/sales/:userid/:date', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const date = req.params.date;
        const [y, m, d] = date.split('-').map(Number);
        const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0);
        const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);

        const sales = await Bill.find({
            userid: userid,
            createdAt: { $gte: startOfDay, $lte: endOfDay }
        });
        res.json(sales);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch sales data' });
    }
});

analyticsRoutes.get('/productsales/:userid/:productid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const productid = req.params.productid;
        const sales = await Bill.find({
            userid: userid,
            cart: { $elemMatch: { productid: productid } }
        });
        res.json(sales);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch product sales data' });
    }
});

analyticsRoutes.get('/getproducts/:userid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const productslist = [];
        const products = await Product.find({
            userid: userid
        });
        for (let i = 0; i < products.length; i++) {
            productslist.push({ id: products[i].productid, name: products[i].productname });
        }
        res.json(productslist);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
analyticsRoutes.get('/productanalytics/:userid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const list = [];
        const products = await Product.find({
            userid: userid
        });
        for (const product of products) {
            const name = product.productname;
            const value = (Number(product.purchase_cost) || 0) * (Number(product.quantity) || 0);
            list.push({ name: name, value: value });
        }
        return res.json({ success: true, data: list });
    }
    catch (error) {
        console.log(error);
        return res.status(500).json({ success: false, message: "Failed to fetch product analytics" });
    }
})

analyticsRoutes.get('/dashboard-summary/:userid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }

        const products = await Product.find({ userid: userid });
        const bills = await Bill.find({ userid: userid });
        const customers = await customerModel.find({ userid: userid });

        let lowStockCount = 0;
        for (const product of products) {
            if ((Number(product.quantity) || 0) <= 5) {
                lowStockCount += 1;
            }
        }

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);

        let todaySales = 0;
        let weeklyBillsCount = 0;
        let weeklyWalkInCount = 0;
        const weeklyCustomerIds = new Set();

        for (const bill of bills) {
            const billTime = bill.createdAt
                ? new Date(bill.createdAt)
                : new Date(parseInt(bill._id.toString().substring(0, 8), 16) * 1000);

            if (billTime >= startOfToday) {
                todaySales += Number(bill.total) || 0;
            }

            if (billTime >= startOfWeek) {
                weeklyBillsCount += 1;
                if (bill.customerid && bill.customerid !== 'none') {
                    weeklyCustomerIds.add(bill.customerid);
                } else {
                    weeklyWalkInCount += 1;
                }
            }
        }

        const weeklyCustomersVisited = weeklyCustomerIds.size + weeklyWalkInCount;

        res.status(200).json({
            lowStockCount,
            todaySales,
            weeklyCustomersVisited,
            weeklyRegisteredCustomers: weeklyCustomerIds.size,
            weeklyWalkInCount,
            weeklyBillsCount,
            totalProducts: products.length,
            totalRegisteredCustomers: customers.length,
        });
    } catch (error) {
        console.error('Error fetching dashboard summary:', error);
        res.status(500).json({ message: 'Failed to fetch dashboard summary' });
    }
});

export default analyticsRoutes;