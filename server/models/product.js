import mongoose from "mongoose";

const productSchema = new mongoose.Schema({
    productid: {
        type: String,
        required: true,
    },
    productname: String,
    price: Number,
    quantity: Number,
    userid: String,
    restocked: Date,
    expirydate: Date,
    category: String,
    purchase_cost: Number
}, { timestamps: true });

productSchema.index({ userid: 1, productid: 1 }, { unique: true });

export default mongoose.model('Product', productSchema);
