import React, { useState, useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import userContext from '../context';


const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const { setName, setUserid, setShopname, setEmailid, setRole, setToken } = useContext(userContext);

  const handleLogin = async (e) => {
    e.preventDefault();

    try {
      const response = await axios.post('http://localhost:5001/login', {
        email,
        password,
      });

      if (response.data.message === 'success') {
        const userRole = response.data.role || 'user';
        setToken(response.data.token);
        setUserid(response.data.userid);
        setShopname(response.data.shopname);
        setEmailid(response.data.email);
        setName(response.data.name);
        setRole(userRole);
        localStorage.setItem('userid', response.data.userid);
        localStorage.setItem('name', response.data.name);
        localStorage.setItem('shopname', response.data.shopname);
        localStorage.setItem('emailid', response.data.email);
        localStorage.setItem('role', userRole);
        localStorage.setItem('token', response.data.token);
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
