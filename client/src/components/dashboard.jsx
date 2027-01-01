import React, { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import userContext from '../context';
import axios from 'axios';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend, LineChart, Line } from 'recharts';

const PIE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

const GUIDE_STEPS = [
  {
    id: 'billing',
    step: 'Step 1',
    title: 'Billing',
    path: '/billing',
    icon: '🧾',
    iconClass: 'action-icon-blue',
    enPrefix: 'Go to the ',
    enBold: 'Billing',
    enSuffix: ' page to create a new bill for a customer and update stock automatically.',
    tePrefix: 'కొత్త బిల్లు చేయడానికి మరియు స్టాక్ అప్‌డేట్ చేయడానికి ',
    teBold: 'బిల్లింగ్',
    teSuffix: ' పేజీకి వెళ్ళండి.',
  },
  {
    id: 'inventory',
    step: 'Step 2',
    title: 'Inventory',
    path: '/inventory',
    icon: '📦',
    iconClass: 'action-icon-green',
    enPrefix: 'Go to the ',
    enBold: 'Inventory',
    enSuffix: ' page to add new products, prices, expiry dates, and stock quantities.',
    tePrefix: 'కొత్త సరుకు, ధరలు మరియు ఎక్స్‌పైరీ తేదీలు జోడించడానికి ',
    teBold: 'ఇన్వెంటరీ',
    teSuffix: ' పేజీకి వెళ్ళండి.',
  },
  {
    id: 'customers',
    step: 'Step 3',
    title: 'Customers',
    path: '/customers',
    icon: '👥',
    iconClass: 'action-icon-rose',
    enPrefix: 'Go to the ',
    enBold: 'Customers',
    enSuffix: ' page to register customers and track their phone numbers and purchases.',
    tePrefix: 'కొత్త కస్టమర్లను నమోదు చేయడానికి మరియు వివరాలు చూడటానికి ',
    teBold: 'కస్టమర్స్',
    teSuffix: ' పేజీకి వెళ్ళండి.',
  },
  {
    id: 'reports',
    step: 'Step 4',
    title: 'Reports',
    path: '/reports',
    icon: '📊',
    iconClass: 'action-icon-amber',
    enPrefix: 'Go to the ',
    enBold: 'Reports',
    enSuffix: ' page to filter sales, stock, customer, or profit reports and download PDFs.',
    tePrefix: 'తేదీల వారీగా రిపోర్టులు చూడటానికి మరియు PDF డౌన్‌లోడ్ చేయడానికి ',
    teBold: 'రిపోర్టులు',
    teSuffix: ' పేజీకి వెళ్ళండి.',
  },
];

const formatShortDate = (isoDate) => {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
};

const formatCurrency = (val) => `₹ ${Number(val || 0).toFixed(2)}`;


const Dashboard = () => {
  const { name, shopname, userid, token, handleLogout } = useContext(userContext);
  const navigate = useNavigate();
  const [salesData, setSalesData] = useState([]);
  const [productSalesData, setProductSalesData] = useState([]);
  const [productProfitData, setProductProfitData] = useState([]);
  const [inventoryValue, setInventoryValue] = useState([]);
  const [guideLang, setGuideLang] = useState('both');
  const getweekdays = () => {
    const weekStart = new Date();
    const weekEnd = new Date();
    weekStart.setDate(weekEnd.getDate() - 6);
    const weekdays = [];
    for (let i = 0; i < 7; i++) {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + i);
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      weekdays.push(`${yyyy}-${mm}-${dd}`);
    }
    return weekdays;
  }
  const getweeklysales = async () => {
    if (!userid || !token) return;
    try {
      const weekdays = getweekdays();
      const weeklysales = [];
      for (const date of weekdays) {
        const salesonthisdate = await getSalesondate(date);
        let sum = 0;
        for (const sale of salesonthisdate) {
          sum += Number(sale.total);
        }
        weeklysales.push({ date, sum });
      }
      setSalesData(weeklysales);
      console.log(weeklysales);
    } catch (err) {
      console.error(err);
    }
  }
  const getSalesondate = async (date) => {
    try {
      const response = await axios.get(`http://localhost:5001/sales/${userid}/${date}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      return response.data;
    } catch (err) {
      if (err.response?.status === 401) handleLogout(true);
      console.error(err);
      return [];
    }
  };
  const getallproductsales = async () => {
    if (!userid || !token) return;
    try {
      const allproductsales = [];
      const products = await axios.get(`http://localhost:5001/getproducts/${userid}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      for (const product of products.data) {
        const productsales = await getproductsales(product.id);
        let totalsold = 0;
        for (const productsale of productsales) {
          totalsold += Number((productsale.cart || []).find((item) => item.productid == product.id)?.count || 0);
        }
        allproductsales.push({ productname: product.name, totalsold });
      }
      setProductSalesData(allproductsales);
    } catch (err) {
      if (err.response?.status === 401) handleLogout(true);
      console.error(err);
    }
  }

  const getproductsales = async (productid) => {
    try {
      const response = await axios.get(`http://localhost:5001/productsales/${userid}/${productid}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      return response.data;
    } catch (err) {
      if (err.response?.status === 401) handleLogout(true);
      console.error(err);
      return [];
    }
  }

  const getproductwiseprofit = async () => {
    if (!userid || !token) return;
    try {
      const list = [];
      const response = await axios.get(`http://localhost:5001/getproductsales/${userid}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      for (const point of response.data) {
        list.push({ name: point.productname, profit: point.revenue - point.purchasecost });
      }
      setProductProfitData(list);
    }
    catch (err) {
      if (err.response?.status === 401) handleLogout(true);
      console.error(err);
    }
  }
  const getinventoryvalue = async () => {
    if (!userid || !token) return;
    try {
      const response = await axios.get(`http://localhost:5001/productanalytics/${userid}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      setInventoryValue(response.data?.data || []);
    } catch (err) {
      if (err.response?.status === 401) handleLogout(true);
      console.error(err);
    }
  }
  useEffect(() => {
    getweeklysales();
    getallproductsales();
    getproductwiseprofit();
    getinventoryvalue();
  }, [userid, token]);

  const totalWeeklySales = salesData.reduce((acc, item) => acc + (Number(item.sum) || 0), 0);
  const totalUnitsSold = productSalesData.reduce((acc, item) => acc + (Number(item.totalsold) || 0), 0);
  const totalProfit = productProfitData.reduce((acc, item) => acc + (Number(item.profit) || 0), 0);
  const totalInventoryValue = inventoryValue.reduce((acc, item) => acc + (Number(item.value) || 0), 0);

  return (
    <div className="dashboard-page">
      <div className="dashboard-banner">
        <h2>Welcome Back, {name || 'Captain'}!</h2>
        <p>
          {shopname ? `${shopname} — ` : ''}Here&apos;s a summary of your business activities.
        </p>
      </div>

      <section className="dashboard-section">
        <h3 className="dashboard-section-title">Immediate Actions</h3>
        <div className="dashboard-actions-grid">
          <button
            type="button"
            className="dashboard-action-card"
            onClick={() => navigate('/billing')}
          >
            <div className="action-icon action-icon-blue">🧾</div>
            <span className="action-title">New Bill</span>
            <span className="action-subtitle">Create &amp; manage bills</span>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() => navigate('/inventory')}
          >
            <div className="action-icon action-icon-green">📦</div>
            <span className="action-title">Inventory</span>
            <span className="action-subtitle">Manage store products</span>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() => navigate('/customers')}
          >
            <div className="action-icon action-icon-rose">👥</div>
            <span className="action-title">Customers</span>
            <span className="action-subtitle">View &amp; add customers</span>
          </button>

          <button
            type="button"
            className="dashboard-action-card"
            onClick={() => navigate('/reports')}
          >
            <div className="action-icon action-icon-amber">📊</div>
            <span className="action-title">Reports</span>
            <span className="action-subtitle">View sales, stock &amp; profit</span>
          </button>
        </div>
      </section>
      <section className="dashboard-section">
        <h3 className="dashboard-section-title">Analytics</h3>
        <div className="dashboard-charts-grid">
          <div className="dashboard-chart-card">
            <div className="dashboard-chart-header">
              <div>
                <h4 className="dashboard-chart-title">Weekly Sales</h4>
                <span className="dashboard-chart-subtitle">Last 7 days revenue</span>
              </div>
              <span className="chart-kpi-badge chart-kpi-blue">{formatCurrency(totalWeeklySales)}</span>
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={salesData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatShortDate}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(value), 'Sales']}
                  labelFormatter={formatShortDate}
                  contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0' }}
                />
                <Bar dataKey="sum" name="Sales" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="dashboard-chart-card">
            <div className="dashboard-chart-header">
              <div>
                <h4 className="dashboard-chart-title">Products Sold</h4>
                <span className="dashboard-chart-subtitle">Units sold by product</span>
              </div>
              <span className="chart-kpi-badge chart-kpi-green">{totalUnitsSold} units</span>
            </div>
            {totalUnitsSold === 0 ? (
              <p className="chart-empty-state">No product sales recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={productSalesData}
                    dataKey="totalsold"
                    nameKey="productname"
                    cx="50%"
                    cy="54%"
                    outerRadius={92}
                    stroke="#ffffff"
                    strokeWidth={2}
                    label
                  >
                    {productSalesData.map((entry, index) => (
                      <Cell
                        key={`cell-${entry.productname || index}`}
                        fill={PIE_COLORS[index % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [`${value} units`, 'Sold']}
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0' }}
                  />
                  <Legend verticalAlign="top" height={32} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="dashboard-chart-card">
            <div className="dashboard-chart-header">
              <div>
                <h4 className="dashboard-chart-title">Profit by Product</h4>
                <span className="dashboard-chart-subtitle">Revenue minus purchase cost</span>
              </div>
              <span className={`chart-kpi-badge ${totalProfit < 0 ? 'chart-kpi-red' : 'chart-kpi-green'}`}>
                {formatCurrency(totalProfit)}
              </span>
            </div>
            {productProfitData.length === 0 ? (
              <p className="chart-empty-state">No product profit data available yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={productProfitData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `₹${v}`}
                  />
                  <Tooltip
                    formatter={(value) => [formatCurrency(value), 'Profit']}
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="profit"
                    name="Profit"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="dashboard-chart-card">
            <div className="dashboard-chart-header">
              <div>
                <h4 className="dashboard-chart-title">Inventory Value</h4>
                <span className="dashboard-chart-subtitle">Current stock cost distribution</span>
              </div>
              <span className="chart-kpi-badge chart-kpi-blue">{formatCurrency(totalInventoryValue)}</span>
            </div>
            {totalInventoryValue === 0 ? (
              <p className="chart-empty-state">No inventory value data available yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={inventoryValue}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="54%"
                    innerRadius={56}
                    outerRadius={92}
                    paddingAngle={2}
                    stroke="#ffffff"
                    strokeWidth={2}
                    label
                  >
                    {inventoryValue.map((entry, index) => (
                      <Cell
                        key={`cell-${entry.name || index}`}
                        fill={PIE_COLORS[index % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [formatCurrency(value), 'Stock Value']}
                    contentStyle={{ borderRadius: '10px', border: '1px solid #e2e8f0' }}
                  />
                  <Legend verticalAlign="top" height={32} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      <footer className="dashboard-footer">
        <div className="dashboard-guide-header">
          <div>
            <h3 className="dashboard-guide-title">How to Use This App</h3>
            <p className="dashboard-guide-subtitle">Click any guide card below to jump straight to that page.</p>
          </div>
          <div className="guide-lang-switch" role="group" aria-label="Guide language">
            <button
              type="button"
              className={guideLang === 'both' ? 'guide-lang-btn active' : 'guide-lang-btn'}
              onClick={() => setGuideLang('both')}
            >
              Both
            </button>
            <button
              type="button"
              className={guideLang === 'en' ? 'guide-lang-btn active' : 'guide-lang-btn'}
              onClick={() => setGuideLang('en')}
            >
              English
            </button>
            <button
              type="button"
              className={guideLang === 'te' ? 'guide-lang-btn active' : 'guide-lang-btn'}
              onClick={() => setGuideLang('te')}
            >
              తెలుగు
            </button>
          </div>
        </div>

        <div className="dashboard-guide-grid">
          {GUIDE_STEPS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="dashboard-guide-card"
              onClick={() => navigate(item.path)}
            >
              <div className="guide-card-top">
                <div className={`action-icon ${item.iconClass}`}>{item.icon}</div>
                <span className="guide-step-pill">{item.step}</span>
                <span className="guide-card-arrow">Open {item.title} →</span>
              </div>

              {(guideLang === 'both' || guideLang === 'en') && (
                <p className="guide-text-en">
                  {item.enPrefix}
                  <strong>{item.enBold}</strong>
                  {item.enSuffix}
                </p>
              )}

              {(guideLang === 'both' || guideLang === 'te') && (
                <p className="guide-text-te">
                  {item.tePrefix}
                  <strong>{item.teBold}</strong>
                  {item.teSuffix}
                </p>
              )}
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
};

export default Dashboard;
