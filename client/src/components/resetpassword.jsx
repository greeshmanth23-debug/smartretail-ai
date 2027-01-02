import React, { useContext, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import userContext from '../context';

const validatePassword = (password) => {
    if (!password) return 'Please enter a new password';
    if (/\s/.test(password)) return 'Password cannot contain spaces';
    if (password.length < 6) return 'Password must be at least 6 characters long';
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        return 'Password must contain at least one letter and one number';
    }
    return null;
};

const ResetPassword = () => {
    const { userid, emailid, handleLogout } = useContext(userContext);
    const navigate = useNavigate();
    const isLoggedIn = Boolean(userid);

    const [email, setEmail] = useState(emailid || '');
    const [newPassword, setNewPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [otp, setOtp] = useState('');
    const [otpSent, setOtpSent] = useState(false);
    const [otpVerified, setOtpVerified] = useState(false);
    const [resetToken, setResetToken] = useState('');
    const [sendingOtp, setSendingOtp] = useState(false);
    const [verifyingOtp, setVerifyingOtp] = useState(false);
    const [updating, setUpdating] = useState(false);

    useEffect(() => {
        if (isLoggedIn && emailid) {
            setEmail(emailid);
        }
    }, [isLoggedIn, emailid]);

    const passwordError = validatePassword(newPassword);

    const handleSendOtp = async () => {
        const trimmedEmail = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            alert('Please enter a valid email address');
            return;
        }

        try {
            setSendingOtp(true);
            const response = await api.post('/forgot-password/send-otp', {
                email: trimmedEmail,
            });
            setOtpSent(true);
            setOtpVerified(false);
            setResetToken('');
            setOtp('');
            alert(response.data?.message || 'OTP sent to your email');
        } catch (err) {
            if (err.response?.status === 401 && isLoggedIn) {
                handleLogout(true);
                return;
            }
            alert(err.response?.data?.message || 'Failed to send OTP');
        } finally {
            setSendingOtp(false);
        }
    };

    const handleVerifyOtp = async () => {
        const trimmedEmail = email.trim().toLowerCase();
        const trimmedOtp = otp.trim();
        if (!trimmedOtp) {
            alert('Please enter the OTP sent to your email');
            return;
        }

        try {
            setVerifyingOtp(true);
            const response = await api.post('/forgot-password/verify-otp', {
                email: trimmedEmail,
                otp: trimmedOtp,
            });
            setOtpVerified(true);
            setResetToken(response.data?.resetToken || '');
            alert('OTP verified! You can now click Update Password.');
        } catch (err) {
            alert(err.response?.data?.message || 'Invalid OTP');
        } finally {
            setVerifyingOtp(false);
        }
    };

    const handleUpdatePassword = async (e) => {
        e.preventDefault();

        if (!otpVerified || !resetToken) {
            alert('Please verify your OTP first');
            return;
        }

        if (passwordError) {
            alert(passwordError);
            return;
        }

        try {
            setUpdating(true);
            await api.post('/forgot-password/reset', {
                email: email.trim().toLowerCase(),
                newPassword,
                resetToken,
            });
            alert('Password updated successfully');
            if (isLoggedIn) {
                navigate('/profile');
            } else {
                navigate('/');
            }
        } catch (err) {
            alert(err.response?.data?.message || 'Failed to update password');
        } finally {
            setUpdating(false);
        }
    };

    return (
        <div className={isLoggedIn ? 'profile-page' : 'signup-page'}>
            <div className="signup-card reset-card">
                <div className="signup-header">
                    <div className="signup-logo">SR</div>
                    <h2>Update Password</h2>
                    <p className="signup-subtitle">
                        Verify your email with an OTP to set a new password
                    </p>
                </div>

                <form className="signup-form" onSubmit={handleUpdatePassword}>
                    <label htmlFor="reset-email">Email</label>
                    <div className="reset-inline-row">
                        <input
                            id="reset-email"
                            type="email"
                            placeholder="Enter your registered email"
                            value={email}
                            readOnly={isLoggedIn}
                            required
                            onChange={(e) => {
                                setEmail(e.target.value);
                                setOtpSent(false);
                                setOtpVerified(false);
                                setResetToken('');
                            }}
                        />
                        <button
                            type="button"
                            className="reset-inline-btn"
                            disabled={sendingOtp || !email.trim()}
                            onClick={handleSendOtp}
                        >
                            {sendingOtp ? 'Sending...' : otpSent ? 'Resend OTP' : 'Send OTP'}
                        </button>
                    </div>

                    {otpSent && (
                        <>
                            <label htmlFor="reset-otp">Enter OTP</label>
                            <div className="reset-inline-row">
                                <input
                                    id="reset-otp"
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder="6-digit OTP from email"
                                    value={otp}
                                    disabled={otpVerified}
                                    onChange={(e) => setOtp(e.target.value)}
                                />
                                <button
                                    type="button"
                                    className="reset-inline-btn"
                                    disabled={verifyingOtp || otpVerified || !otp.trim()}
                                    onClick={handleVerifyOtp}
                                >
                                    {otpVerified ? 'Verified ✓' : verifyingOtp ? 'Checking...' : 'Confirm OTP'}
                                </button>
                            </div>
                        </>
                    )}

                    {otpVerified && (
                        <p className="reset-verified-badge">
                            OTP confirmed — enter a valid new password and click Update Password.
                        </p>
                    )}

                    <label htmlFor="reset-new-password">New Password</label>
                    <div className="profile-password-wrap">
                        <input
                            id="reset-new-password"
                            type={showPassword ? 'text' : 'password'}
                            placeholder="Enter new password"
                            value={newPassword}
                            required
                            onChange={(e) => setNewPassword(e.target.value)}
                        />
                        <button
                            type="button"
                            className="profile-toggle-btn"
                            onClick={() => setShowPassword((prev) => !prev)}
                        >
                            {showPassword ? 'Hide' : 'Show'}
                        </button>
                    </div>
                    <p className={`reset-rules-hint ${newPassword && passwordError ? 'invalid' : ''}`}>
                        {newPassword && passwordError
                            ? passwordError
                            : 'Rule: minimum 6 characters, no spaces, with at least 1 letter and 1 number.'}
                    </p>

                    <button
                        type="submit"
                        disabled={!otpVerified || Boolean(passwordError) || updating}
                    >
                        {updating ? 'Updating...' : 'Update Password'}
                    </button>
                </form>

                <p className="login-text">
                    {isLoggedIn ? (
                        <Link to="/profile">← Back to Profile</Link>
                    ) : (
                        <Link to="/">← Back to Login</Link>
                    )}
                </p>
            </div>
        </div>
    );
};

export default ResetPassword;
