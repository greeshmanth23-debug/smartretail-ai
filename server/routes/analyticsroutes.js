import express from 'express';
import mongoose from 'mongoose';
import Bill from '../models/bill.js';
import Product from '../models/product.js';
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

export default analyticsRoutes;