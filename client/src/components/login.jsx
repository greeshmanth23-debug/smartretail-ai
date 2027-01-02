import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import userContext from '../context';


const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const { setName, setUserid, setShopname, setEmailid, setRole } = useContext(userContext);

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      const response = await api.post('/login', {
        email,
        password,
      });

      if (response.data.message === 'success') {
        const userRole = response.data.role || 'user';
        setUserid(response.data.userid);
        setShopname(response.data.shopname);
        setEmailid(response.data.email);
        setName(response.data.name);
        setRole(userRole);
        alert('Login successful');
        navigate(userRole === 'admin' ? '/admin' : '/dashboard');
      } else if (response.data.message === 'notfound') {
        alert('Invalid email');
      } else if (response.data.message === 'invalidpassword') {
        alert('Invalid password');
      } else {
        alert('Something went wrong. Please try again.');
      }
    } catch (error) {
      alert('Something went wrong. Please try again.');
    }
  };

  return (
    <div className="signup-page">
      <div className="signup-card">
        <div className="signup-header">
          <div className="signup-logo">SR</div>
          <h2>Login</h2>
          <p className="signup-subtitle">Welcome back</p>
        </div>
        <form className="signup-form" onSubmit={handleLogin}>
          <label htmlFor="email">Email</label>
          <input
            type="email"
            id="email"
            name="email"
            placeholder="Enter your email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <label htmlFor="password">Password</label>
          <input
            type="password"
            id="password"
            name="password"
            placeholder="Enter your password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="login-forgot-row">
            <Link to="/forgot-password">Forgot Password?</Link>
          </div>
          <button type="submit">Login</button>
        </form>
        <p className="login-text">
          Don’t have an account? <Link to="/signup">Sign Up</Link>
        </p>
      </div>
    </div>
  );
};

export default Login;
