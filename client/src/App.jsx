import React, { useState } from 'react';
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

const App = () => {
  const [name, setName] = useState(() => localStorage.getItem('name'));
  const [userid, setUserid] = useState(() => localStorage.getItem('userid'));
  const [shopname, setShopname] = useState(() => localStorage.getItem('shopname'));
  const [emailid, setEmailid] = useState(() => localStorage.getItem('emailid'));
  const [role, setRole] = useState(() => localStorage.getItem('role'));
  const [token, setToken] = useState(() => localStorage.getItem('token'));

  const handleLogout = (expired = false) => {
    const hadToken = Boolean(localStorage.getItem('token'));
    const currentUserId = localStorage.getItem('userid');
    setUserid(null);
    setName(null);
    setShopname(null);
    setEmailid(null);
    setRole(null);
    setToken(null);
    localStorage.removeItem('userid');
    localStorage.removeItem('name');
    localStorage.removeItem('shopname');
    localStorage.removeItem('emailid');
    localStorage.removeItem('role');
    localStorage.removeItem('pass');
    localStorage.removeItem('token');
    if (currentUserId) {
      localStorage.removeItem(`billing_cart_${currentUserId}`);
      localStorage.removeItem(`billing_customer_${currentUserId}`);
      localStorage.removeItem(`genie_chat_${currentUserId}`);
    }
    if (expired && hadToken) {
      alert('Session expired. Please log in again.');
    }
  };

  const isAuthenticated = userid !== null && token !== null && (role === 'user' || role === 'admin');
  const isAdmin = isAuthenticated && role === 'admin';
  const isUser = isAuthenticated && role === 'user';
  const defaultRoute = isAdmin ? '/admin' : isUser ? '/dashboard' : '/';

  return (
    <userContext.Provider value={{ name, setName, userid, setUserid, shopname, setShopname, emailid, setEmailid, role, setRole, token, setToken, handleLogout }}>
      <Router>
        <div className={isAuthenticated ? 'app-shell' : 'App'}>
          {isAuthenticated && <Sidebar />}
          <main className={isAuthenticated ? 'app-content' : ''}>
            <Routes>
              <Route path="/" element={isAuthenticated ? <Navigate to={defaultRoute} replace /> : <Login />} />
              <Route path="/signup" element={isAuthenticated ? <Navigate to={defaultRoute} replace /> : <Signup />} />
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
