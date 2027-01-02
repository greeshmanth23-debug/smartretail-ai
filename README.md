# SmartRetail AI

**SmartRetail AI** is a multi-tenant MERN stack retail management application for local shopkeepers to manage inventory, customers, billing, analytics, and reports — with the AI assistant (**Genie**) and voice billing currently in development on the `ai-genie` branch.

---

## Problem Statement
Small retail shops often rely on manual registers and rough estimates, causing:
* Slow billing and stock calculation mistakes
* No real-time visibility into stock levels, purchase costs, or upcoming expiry dates
* Limited visibility into daily revenue, product-wise profit, and repeat customers
* Lack of affordable, simple digital tools tailored for everyday shopkeepers

---

## Solution Overview
SmartRetail AI provides each registered shopkeeper with an isolated workspace (scoped by `userid`) to run day-to-day store operations from one clean web app:
* **Inventory & Expiry Tracking:** Track buying price, selling price, category, stock quantity, restock date, and expiry date
* **Fast Billing:** Add in-stock products to a cart, link registered or walk-in customers, generate sequential bills, and automatically deduct stock
* **Visual Analytics & Reports:** View interactive charts on the dashboard and export filtered PDF reports
* **Role-Based Access Control:** Separate shopkeeper (`user`) and platform administrator (`admin`) experiences backed by JWT and `bcryptjs`
* **AI Assistant (In Development):** A separate Python FastAPI service for **Genie** (to answer shop questions strictly from real store data) and voice billing

---

## Tech Stack
| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite, React Router DOM, Axios, Recharts |
| **Backend** | Node.js, Express 5, Mongoose |
| **Database** | MongoDB / MongoDB Atlas |
| **Authentication & Security** | `bcryptjs` password hashing, `jsonwebtoken` (JWT), role-based Express middlewares (`authMiddleware`, `adminMiddleware`) |
| **AI Service (In Progress)** | Python FastAPI microservice + LLM tool calling (`ai-genie` branch — not live yet) |

---

## Implemented Features (Working Today)
* **Signup & Login:** Secure registration and login with `bcryptjs` hashing and 1-hour JWT authentication
* **Multi-Tenant Isolation:** Every shop's products, customers, and bills are isolated by `userid` and verified against the JWT on protected routes
* **Dashboard:** 4 Recharts visualizations (7-day sales bar chart, units sold pie chart, profit-by-product line chart, inventory stock value donut chart) plus a bilingual English / తెలుగు (Telugu) quick-start guide
* **Inventory Management:** Add, edit, delete, search, filter by category, and filter by date range
* **Customer Management:** Add, edit, delete, search, and filter shop customers by date range
* **Billing:** Create bills for registered or walk-in customers, block out-of-stock additions, and auto-decrement product inventory in MongoDB
* **Reports with PDF Export:** Sales, Inventory, Profit & Loss, and Customers reports with date-range/search filtering and client-side PDF download
* **Profile Management:** Shopkeeper profile editing with client-side validation and optional password updates
* **Admin Panel:** Protected `/admin` dashboard to view registered shop owners, total sales per shop, and delete user accounts along with all related products, customers, and bills

---

## Project Structure
```text
Smartretail-ai/
├── client/                         # React 19 + Vite frontend
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── App.jsx                 # Role-based routing & auth context state
│       ├── context.js              # React Context for session state
│       ├── main.jsx
│       ├── index.css
│       ├── utils/
│       │   ├── api.js              # Axios instance using VITE_API_URL
│       │   └── downloadPdf.js      # Client-side PDF report generator
│       └── components/
│           ├── admin.jsx
│           ├── billing.jsx
│           ├── customers.jsx
│           ├── customersreport.jsx
│           ├── dashboard.jsx
│           ├── inventory.jsx
│           ├── inventoryreport.jsx
│           ├── login.jsx
│           ├── profile.jsx
│           ├── profitlossreport.jsx
│           ├── reports.jsx
│           ├── salesreport.jsx
│           ├── sidebar.jsx
│           └── signup.jsx
├── server/                         # Express 5 + Mongoose backend
│   ├── index.js                    # App setup, CORS, routes, MongoDB connection
│   ├── package.json
│   ├── middlewares/
│   │   ├── Authmiddleware.js       # Verifies JWT + user role + DB existence
│   │   └── Adminmiddleware.js      # Verifies JWT + admin role + DB existence
│   ├── models/
│   │   ├── bill.js
│   │   ├── customer.js
│   │   ├── product.js
│   │   └── user.js
│   └── routes/
│       ├── adminroutes.js
│       ├── analyticsroutes.js
│       ├── billingroutes.js
│       ├── customerroutes.js
│       ├── productroutes.js
│       └── userroutes.js
└── README.md
```

---

## Local Setup

### Prerequisites
* Node.js (v18+ recommended) and npm
* A MongoDB connection URI (local MongoDB or MongoDB Atlas)

### 1. Backend Setup (`server/`)
```sh
cd server
npm install
```
Create a `server/.env` file with the following environment variables:
```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_random_jwt_secret
PORT=5001
```
Start the backend server:
```sh
nodemon index.js
```
*(Or `node index.js` without nodemon.)*

### 2. Frontend Setup (`client/`)
```sh
cd client
npm install
```
Copy `client/.env.example` to `client/.env`:
```env
VITE_API_URL=http://localhost:5001
```
Start the Vite development server:
```sh
npm run dev
```
Open the local URL printed by Vite (typically `http://localhost:5173`).

---

## API Overview

| Group | Endpoints | Auth Middleware |
| :--- | :--- | :--- |
| **Auth & Profile** | `POST /signup`, `POST /login`, `PUT /update` | Public (`/signup`, `/login`), `authMiddleware` (`/update`) |
| **Inventory** | `POST /addproduct`, `GET /getallproducts/:userid`, `DELETE /deleteproduct/:id`, `GET /getproductsales/:userid` | `authMiddleware` (`role: 'user'`) |
| **Customers** | `POST /addcustomer`, `GET /getallcustomers/:userid`, `DELETE /deletecustomer/:id` | `authMiddleware` (`role: 'user'`) |
| **Billing** | `POST /generatebill/:userid`, `GET /getbillno/:userid`, `GET /getnoofbills/:customerid`, `GET /getallbills/:userid` | `authMiddleware` (`role: 'user'`) |
| **Analytics** | `GET /sales/:userid/:date`, `GET /productsales/:userid/:productid`, `GET /getproducts/:userid`, `GET /productanalytics/:userid` | `authMiddleware` (`role: 'user'`) |
| **Admin** | `GET /admin/users`, `DELETE /admin/users/:userid` | `adminMiddleware` (`role: 'admin'`) |

---

## Roadmap
* **Genie AI Assistant (`ai-genie` branch — in development):** Build a Python FastAPI AI service (`React -> Express -> FastAPI -> LLM`) using tool/function calling scoped by `userid` so Genie answers shopkeeper questions strictly from real inventory, sales, expiry, and profit data
* **Voice Billing:** Add Telugu and English speech-to-text billing support
* **AI Insights & Alerts:** Automated low-stock reorder and upcoming expiry alerts
* **Public Cloud Deployment:** Deploy the React client, Express backend, Python FastAPI AI service, and MongoDB Atlas for live public access

---

## Author
**Greeshmanth**
* B.Tech Computer Science & Engineering (2024–2028)
* Full-Stack MERN Developer
