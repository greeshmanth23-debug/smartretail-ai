import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Signup from './components/signup';
import Login from './components/login';
import Dashboard from './components/dashboard';
import Inventory from './components/inventory';
import Customers from './components/customers';
import Billing from './components/billing';
import Reports from './components/reports';
import Inventoryreport from './components/inventoryreport';
import Customersreport from './components/customersreport';
import Salesreport from './components/salesreport';
import Profitlossreport from './components/profitlossreport';
import Sidebar from './components/sidebar';
import userContext from './context';
import Profile from './components/profile';
import Admin from './components/admin';
import Genie from './components/genie';
import ResetPassword from './components/resetpassword';
import api from './utils/api';

const LEGACY_STORAGE_KEYS = ['userid', 'name', 'shopname', 'emailid', 'role', 'pass', 'token'];

const clearLegacyLocalStorage = () => {
  for (const key of LEGACY_STORAGE_KEYS) {
    localStorage.removeItem(key);
  }
};

const App = () => {
  const [name, setName] = useState(null);
  const [userid, setUserid] = useState(null);
  const [shopname, setShopname] = useState(null);
  const [emailid, setEmailid] = useState(null);
  const [role, setRole] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    clearLegacyLocalStorage();
    const restoreSession = async () => {
      try {
        const response = await api.get('/me');
        if (response.data?.userid) {
          setUserid(response.data.userid);
          setName(response.data.name);
          setShopname(response.data.shopname);
          setEmailid(response.data.email);
          setRole(response.data.role || 'user');
        }
      } catch {
        setUserid(null);
        setName(null);
        setShopname(null);
        setEmailid(null);
        setRole(null);
      } finally {
        setAuthLoading(false);
      }
    };

    restoreSession();
  }, []);

  const handleLogout = async (expired = false) => {
    const hadUser = Boolean(userid);
    const currentUserId = userid;
    setUserid(null);
    setName(null);
    setShopname(null);
    setEmailid(null);
    setRole(null);
    clearLegacyLocalStorage();

    if (currentUserId) {
      sessionStorage.removeItem(`billing_cart_${currentUserId}`);
      sessionStorage.removeItem(`billing_customer_${currentUserId}`);
      sessionStorage.removeItem(`genie_chat_${currentUserId}`);
      localStorage.removeItem(`billing_cart_${currentUserId}`);
      localStorage.removeItem(`billing_customer_${currentUserId}`);
      localStorage.removeItem(`genie_chat_${currentUserId}`);
    }

    try {
      await api.post('/logout');
    } catch {
      // ignore network errors during logout
    }

    if (expired && hadUser) {
      alert('Session expired. Please log in again.');
    }
  };

  const isAuthenticated = userid !== null && (role === 'user' || role === 'admin');
  const isAdmin = isAuthenticated && role === 'admin';
  const isUser = isAuthenticated && role === 'user';
  const defaultRoute = isAdmin ? '/admin' : isUser ? '/dashboard' : '/';

  if (authLoading) {
    return (
      <div className="signup-page">
        <p className="page-empty">Loading SmartRetail AI...</p>
      </div>
    );
  }

  return (
    <userContext.Provider value={{ name, setName, userid, setUserid, shopname, setShopname, emailid, setEmailid, role, setRole, handleLogout }}>
      <Router>
        <div className={isAuthenticated ? 'app-shell' : 'App'}>
          {isAuthenticated && <Sidebar />}
          <main className={isAuthenticated ? 'app-content' : ''}>
            <Routes>
              <Route path="/" element={isAuthenticated ? <Navigate to={defaultRoute} replace /> : <Login />} />
              <Route path="/signup" element={isAuthenticated ? <Navigate to={defaultRoute} replace /> : <Signup />} />
              <Route path="/forgot-password" element={<ResetPassword />} />
              <Route path="/dashboard" element={isUser ? <Dashboard /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/genie" element={isUser ? <Genie /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/inventory" element={isUser ? <Inventory /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/customers" element={isUser ? <Customers /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/billing" element={isUser ? <Billing /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/reports" element={isUser ? <Reports /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/inventoryreport" element={isUser ? <Inventoryreport /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/customersreport" element={isUser ? <Customersreport /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/salesreport" element={isUser ? <Salesreport /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/profitlossreport" element={isUser ? <Profitlossreport /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/profile" element={isUser ? <Profile /> : <Navigate to={isAdmin ? '/admin' : '/'} replace />} />
              <Route path="/admin" element={isAdmin ? <Admin /> : <Navigate to={isUser ? '/dashboard' : '/'} replace />} />
              <Route path="*" element={<Navigate to={defaultRoute} replace />} />
            </Routes>
          </main>
        </div>
      </Router>
    </userContext.Provider>
  );
};

export default App;
