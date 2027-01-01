import React, { useState, useContext } from 'react';
import userContext from '../context';
import axios from 'axios';

const Profile = () => {
    const { name, setName, userid, shopname, setShopname, emailid, setEmailid, token, handleLogout } = useContext(userContext);
    const [newPassword, setNewPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const handlechange = async (e) => {
        e.preventDefault();

        const trimmedName = (name || '').trim();
        const trimmedShopname = (shopname || '').trim();
        const trimmedEmail = (emailid || '').trim().toLowerCase();
        const passwordValue = newPassword;

        if (!trimmedName || trimmedName.length < 2) {
            alert('Full name must be at least 2 characters');
            return;
        } else if (!trimmedShopname || trimmedShopname.length < 2) {
            alert('Shop name must be at least 2 characters');
            return;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            alert('Please enter a valid email address');
            return;
        } else if (passwordValue.length > 0 && /\s/.test(passwordValue)) {
            alert('Password cannot contain spaces');
            return;
        } else if (passwordValue.length > 0 && passwordValue.length < 6) {
            alert('Password must be at least 6 characters long');
            return;
        } else if (passwordValue.length > 0 && (!/[A-Za-z]/.test(passwordValue) || !/\d/.test(passwordValue))) {
            alert('Password must contain at least one letter and one number');
            return;
        } else {
            try {
                const payload = {
                    userid: userid,
                    name: trimmedName,
                    shopname: trimmedShopname,
                    emailid: trimmedEmail,
                };
                if (passwordValue.length > 0) {
                    payload.pass = passwordValue;
                }
                await axios.put('http://localhost:5001/update', payload, {
                    headers: { authorization: `Bearer ${token}` },
                });
                setName(trimmedName);
                setShopname(trimmedShopname);
                setEmailid(trimmedEmail);
                setNewPassword('');
                localStorage.setItem('name', trimmedName);
                localStorage.setItem('shopname', trimmedShopname);
                localStorage.setItem('emailid', trimmedEmail);
                alert('Profile updated successfully');
            } catch (err) {
                if (err.response?.status === 401) {
                    handleLogout(true);
                    return;
                }
                alert(err.response?.data?.message || 'Error updating profile');
            }
        }
    };

    return (
        <div className="profile-page">
            <div className="profile-card">
                <div className="profile-banner">
                    <div className="profile-avatar">
                        {(shopname || name || 'U')[0].toUpperCase()}
                    </div>
                    <div className="profile-banner-info">
                        <h2>{name || 'Store Owner'}</h2>
                        <p>{shopname || 'SmartRetail Store'} · {emailid || ''}</p>
                    </div>
                </div>

                <form className="profile-form" onSubmit={handlechange}>
                    <div className="profile-form-grid">
                        <div className="control-field">
                            <label htmlFor="profile-name">Full Name</label>
                            <input
                                id="profile-name"
                                type="text"
                                value={name || ''}
                                placeholder="Enter your name"
                                required
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>

                        <div className="control-field">
                            <label htmlFor="profile-shopname">Shop Name</label>
                            <input
                                id="profile-shopname"
                                type="text"
                                value={shopname || ''}
                                placeholder="Enter your shop name"
                                required
                                onChange={(e) => setShopname(e.target.value)}
                            />
                        </div>

                        <div className="control-field">
                            <label htmlFor="profile-email">Email Address</label>
                            <input
                                id="profile-email"
                                type="email"
                                value={emailid || ''}
                                placeholder="Enter your email"
                                required
                                onChange={(e) => setEmailid(e.target.value)}
                            />
                        </div>

                        <div className="control-field">
                            <label htmlFor="profile-password">New Password (Optional)</label>
                            <div className="profile-password-wrap">
                                <input
                                    id="profile-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={newPassword}
                                    placeholder="Leave blank to keep current password"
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
                        </div>
                    </div>

                    <div className="profile-actions">
                        <button type="submit" className="btn-primary-blue">
                            Update Profile
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default Profile;