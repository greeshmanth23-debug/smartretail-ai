import mongoose from "mongoose";

const customerSchema = new mongoose.Schema({
    userid: {
        type: String,
        required: true
    },
    customerid: {
        type: String,
        required: true,
    },
    customername: {
        type: String,
        required: true
    },
    customerphone: {
        type: String,
        required: true
    }
}, { timestamps: true });

customerSchema.index({ userid: 1, customerid: 1 }, { unique: true });

export default mongoose.model("customer", customerSchema);
