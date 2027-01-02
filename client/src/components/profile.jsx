import React, { useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import userContext from '../context';
import api from '../utils/api';

const Profile = () => {
    const { name, setName, userid, shopname, setShopname, emailid, setEmailid, handleLogout } = useContext(userContext);
    const [fullName, setFullName] = useState(name || '');
    const [shopName, setShopName] = useState(shopname || '');
    const [email, setEmail] = useState(emailid || '');
    const navigate = useNavigate();

    useEffect(() => {
        setFullName(name || '');
        setShopName(shopname || '');
        setEmail(emailid || '');
    }, [name, shopname, emailid]);

    const handlechange = async (e) => {
        e.preventDefault();

        const trimmedName = fullName.trim();
        const trimmedShopname = shopName.trim();
        const trimmedEmail = email.trim().toLowerCase();

        if (!trimmedName || trimmedName.length < 2) {
            alert('Full name must be at least 2 characters');
            return;
        } else if (!trimmedShopname || trimmedShopname.length < 2) {
            alert('Shop name must be at least 2 characters');
            return;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            alert('Please enter a valid email address');
            return;
        } else {
            try {
                await api.put('/update', {
                    userid: userid,
                    name: trimmedName,
                    shopname: trimmedShopname,
                    emailid: trimmedEmail,
                });
                setName(trimmedName);
                setShopname(trimmedShopname);
                setEmailid(trimmedEmail);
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
                                value={fullName}
                                placeholder="Enter your name"
                                required
                                onChange={(e) => setFullName(e.target.value)}
                            />
                        </div>

                        <div className="control-field">
                            <label htmlFor="profile-shopname">Shop Name</label>
                            <input
                                id="profile-shopname"
                                type="text"
                                value={shopName}
                                placeholder="Enter your shop name"
                                required
                                onChange={(e) => setShopName(e.target.value)}
                            />
                        </div>

                        <div className="control-field">
                            <label htmlFor="profile-email">Email Address</label>
                            <input
                                id="profile-email"
                                type="email"
                                value={email}
                                placeholder="Enter your email"
                                required
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="profile-actions">
                        <button type="submit" className="btn-primary-blue">
                            Update Profile
                        </button>
                        <button
                            type="button"
                            className="btn-secondary-outline"
                            onClick={() => navigate('/forgot-password')}
                        >
                            Update Password
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default Profile;
