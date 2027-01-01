import React, { useContext, useEffect, useState } from 'react';
import axios from 'axios';
import userContext from '../context';

const Admin = () => {
    const { token, handleLogout } = useContext(userContext);
    const [users, setUsers] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);
    const [deletingId, setDeletingId] = useState(null);

    const fetchUsers = async () => {
        if (!token) return;
        try {
            setLoading(true);
            const response = await axios.get('http://localhost:5001/admin/users', {
                headers: { authorization: `Bearer ${token}` },
            });
            setUsers(response.data || []);
        } catch (error) {
            if (error.response?.status === 401) {
                handleLogout(true);
                return;
            }
            console.error('Error fetching users:', error);
            alert(error.response?.data?.message || 'Failed to fetch users');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUsers();
    }, [token]);

    const handleDeleteUser = async (user) => {
        const confirmed = window.confirm(
            `Delete user "${user.name}" (${user.shopname}) and all related products, customers, and sales data?`
        );
        if (!confirmed) return;

        try {
            setDeletingId(user.userid);
            await axios.delete(`http://localhost:5001/admin/users/${user.userid}`, {
                headers: { authorization: `Bearer ${token}` },
            });
            setUsers((prev) => prev.filter((item) => item.userid !== user.userid));
            alert('User and all related data deleted successfully');
        } catch (error) {
            if (error.response?.status === 401) {
                handleLogout(true);
                return;
            }
            console.error('Error deleting user:', error);
            alert(error.response?.data?.message || 'Failed to delete user');
        } finally {
            setDeletingId(null);
        }
    };

    const query = searchQuery.trim().toLowerCase();
    const filteredUsers = users.filter((user) => {
        if (!query) return true;
        return (
            (user.name || '').toLowerCase().includes(query) ||
            (user.shopname || '').toLowerCase().includes(query) ||
            (user.mobilenumber || '').toLowerCase().includes(query) ||
            (user.email || '').toLowerCase().includes(query)
        );
    });

    const totalPlatformSales = users.reduce(
        (sum, user) => sum + (Number(user.totalSales) || 0),
        0
    );

    return (
        <div className="manage-page">
            <div className="dashboard-banner admin-banner">
                <div>
                    <h2>Admin Panel</h2>
                    <p>Manage registered shop owners and review total sales per account</p>
                </div>
            </div>

            <div className="admin-summary-grid">
                <div className="admin-stat-card">
                    <span className="admin-stat-label">Total Registered Users</span>
                    <strong className="admin-stat-value">{users.length}</strong>
                </div>
                <div className="admin-stat-card">
                    <span className="admin-stat-label">Combined Platform Sales</span>
                    <strong className="admin-stat-value">₹ {totalPlatformSales.toFixed(2)}</strong>
                </div>
            </div>

            <div className="manage-filter-bar manage-filter-bar-single">
                <div className="control-field">
                    <label htmlFor="admin-user-search">Search Users</label>
                    <input
                        id="admin-user-search"
                        type="text"
                        placeholder="Search by name, shop, mobile, or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
            </div>

            <div className="manage-table-card">
                {loading ? (
                    <p className="page-empty">Loading users...</p>
                ) : filteredUsers.length === 0 ? (
                    <p className="page-empty">No users found.</p>
                ) : (
                    <div className="page-table-wrap">
                        <table className="page-table">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Name</th>
                                    <th>Shop Name</th>
                                    <th>Mobile Number</th>
                                    <th>Email</th>
                                    <th>Total Sales</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredUsers.map((user, index) => (
                                    <tr key={user.userid}>
                                        <td>{index + 1}</td>
                                        <td>{user.name}</td>
                                        <td>{user.shopname}</td>
                                        <td>{user.mobilenumber || '-'}</td>
                                        <td>{user.email}</td>
                                        <td className="price-cell">
                                            ₹ {Number(user.totalSales || 0).toFixed(2)}
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                className="btn-outline-delete"
                                                disabled={deletingId === user.userid}
                                                onClick={() => handleDeleteUser(user)}
                                            >
                                                {deletingId === user.userid ? 'Deleting...' : 'Delete'}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Admin;
