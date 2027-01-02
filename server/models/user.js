import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
    userid: {
        type: String,
        required: true,
        unique: true,
    },
    username: {
        type: String,
        required: true
    },
    shopname: {
        type: String,
        required: true
    },
    mobilenumber: {
        type: String,
        default: ''
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['user', 'admin'],
        default: 'user'
    },
    resetOtpHash: {
        type: String,
        default: null
    },
    resetOtpExpires: {
        type: Date,
        default: null
    },
    resetOtpAttempts: {
        type: Number,
        default: 0
    },
    resetOtpVerified: {
        type: Boolean,
        default: false
    }
});

const User = mongoose.model('User', userSchema);

export default User;