import express from 'express';
import mongoose from 'mongoose';
import Bill from '../models/bill.js';
import Product from '../models/product.js';
import authMiddleware from '../middlewares/Authmiddleware.js';
const billingRoutes = express.Router();

billingRoutes.post('/generatebill/:userid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const cart = req.body.cart;
        const total = req.body.total;
        const customerid = req.body.customerid;
        const billno = await Bill.countDocuments({ userid: userid }) + 1;
        const bill = new Bill({
            userid,
            cart,
            total,
            customerid,
            billno
        });


        for (const item of cart) {
            await Product.updateOne({ productid: item.productid, userid: userid }, { $inc: { quantity: -item.count } });
        }

        await bill.save();
        res.status(200).json({ message: 'bill generated successfully' });

    } catch (err) {
        console.error(err);
    }
});
billingRoutes.get('/getbillno/:userid', authMiddleware, async (req, res) => {
    try {
        const userid = req.params.userid;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const billno = await Bill.countDocuments({ userid: userid }) + 1;
        res.status(200).json({ billno: billno });
    } catch (err) {
        console.error(err);
    }
});
billingRoutes.get('/getnoofbills/:customerid', authMiddleware, async (req, res) => {
    try {
        const { customerid } = req.params;
        const bills = await Bill.countDocuments({ customerid: customerid, userid: req.userid });
        res.status(200).json({ bills: bills });
    } catch (error) {
        console.error('Error fetching number of bills:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

billingRoutes.get('/getallbills/:userid', authMiddleware, async (req, res) => {
    try {
        const { userid } = req.params;
        if (userid !== req.userid) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        const bills = await Bill.find({ userid: userid });
        res.status(200).json(bills);
    } catch (error) {
        console.error('Error fetching all bills:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
});

export default billingRoutes;