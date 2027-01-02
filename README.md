# SmartRetail AI

**SmartRetail AI** is a multi-tenant MERN + Python FastAPI retail management and AI assistant platform for local shopkeepers to run inventory, customers, billing, analytics, PDF reports, Telugu/English voice billing, and shop-specific AI insights.

---

## Problem Statement
Small retail shops often rely on manual registers and rough estimates, causing:
* Slow billing and stock calculation mistakes
* No real-time visibility into low stock, purchase costs, or upcoming expiry dates
* Limited visibility into daily revenue, product-wise profit, and repeat customers
* Lack of affordable, vernacular-friendly digital tools tailored for everyday shopkeepers

---

## Solution Overview
SmartRetail AI gives each registered shopkeeper an isolated workspace (scoped by `userid`) powered by a React frontend, an Express API gateway, MongoDB Atlas, and a Python FastAPI AI microservice (**Genie**):
* **Inventory & Expiry Tracking:** Track buying price, selling price, category, stock quantity, restock date, and expiry date with per-shop unique IDs
* **Fast Manual & Adaptive Voice Billing:** Create bills manually or speak items in English / తెలుగు (Telugu) with automatic silence stop, `chalu`/`done`/`bill` hands-free checkout, and shop-specific phrase learning (`voice_memories`)
* **Genie AI Shop Assistant:** Multi-turn AI chat that calls real MongoDB tools scoped strictly to the logged-in shop's `userid` (never inventing numbers or accessing other shops), paired with live AI suggestions
* **Live Store Overview & Real-Time Alerts:** Dashboard KPI cards (low stock, today's sales, weekly customers, total products), Recharts visualizations, and real-time stock/expiry/sales alerts & AI hints
* **Security & Role-Based Access Control:** `httpOnly` cookie JWT authentication, `bcryptjs` password hashing, DB-verified `authMiddleware` and `adminMiddleware`, OTP email password reset, and `INTERNAL_API_SECRET` protection for the AI service

---

## Tech Stack
| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite, React Router DOM, Axios (`withCredentials`), Recharts |
| **Backend Gateway** | Node.js, Express 5, Mongoose, Nodemailer (OTP emails) |
| **Database** | MongoDB / MongoDB Atlas |
| **Authentication & Security** | `httpOnly` cookie JWT (`jsonwebtoken`), `bcryptjs`, role-based middlewares (`authMiddleware`, `adminMiddleware`), shared `INTERNAL_API_SECRET` |
| **AI Service** | Python FastAPI, Pydantic, Uvicorn, Google GenAI SDK (`google-genai`), PyMongo |

---

## Implemented Features
* **Signup, Login & OTP Password Reset:** Registration and login using `httpOnly` JWT cookies (`GET /me`, `POST /logout`), plus email OTP verification (`POST /forgot-password/send-otp`, `verify-otp`, `reset`) accessible from both Login and Profile
* **Multi-Tenant Isolation:** Every shop's products, customers, bills, and voice memories are isolated by `userid` and verified against the authenticated JWT and database user record
* **Dashboard:**
  * 4 Live Store Overview KPI cards (Low Stock Items, Today's Sales, Customers Visited This Week, Total Products)
  * Real-Time Alerts & AI Hints panel (auto-refreshed via `/genie/insights`)
  * 4 Recharts visualizations (7-day sales bar chart, units sold pie chart, profit-by-product line chart, inventory stock value donut chart)
  * Bilingual English / తెలుగు (Telugu) quick-start guide
* **Genie AI (`/genie`):** Multi-turn conversational assistant with `sessionStorage` chat persistence, safe markdown formatting, tool calling against real MongoDB shop collections, and a Real-Time AI Suggestions panel
* **Voice Billing (`/billing`):** Record English/Telugu speech (`128 kbps`, noise suppression), adaptive ambient-noise pause detection, multi-item cart matching, automatic hands-free bill completion on `chalu`/`done`/`bill`, Walk-in or selected customer support, and **Teach Genie** phrase-to-product memory
* **Inventory & Customers:** Add, search, filter, and delete products and customers per shop
* **Reports with PDF Export:** Sales, Inventory, Profit & Loss, and Customers reports with date-range/search filtering and client-side PDF download
* **Profile & Admin Panel:** Shopkeeper profile editing (`PUT /update`), password updates, and a protected `/admin` panel to inspect registered shop owners, view total sales per shop, and cascade-delete user accounts

---

## Project Structure
```text
Smartretail-ai/
├── ai-service/                     # Python FastAPI + Gemini AI microservice
│   ├── .env.example
│   ├── .gitignore
│   ├── db.py                       # MongoDB Atlas connection helper
│   ├── main.py                     # FastAPI endpoints (/health, /chat, /voice-bill, /voice-learn, /insights)
│   ├── requirements.txt
│   └── tools.py                    # userid-scoped read-only MongoDB tools for Genie
├── client/                         # React 19 + Vite frontend
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── App.jsx                 # Cookie session restore (/me), routing & context
│       ├── context.js              # React Context for session state
│       ├── main.jsx
│       ├── index.css
│       ├── utils/
│       │   ├── api.js              # Axios instance (VITE_API_URL + withCredentials)
│       │   └── downloadPdf.js      # Client-side PDF report generator
│       └── components/
│           ├── admin.jsx
│           ├── billing.jsx
│           ├── customers.jsx
│           ├── customersreport.jsx
│           ├── dashboard.jsx
│           ├── genie.jsx
│           ├── inventory.jsx
│           ├── inventoryreport.jsx
│           ├── login.jsx
│           ├── profile.jsx
│           ├── profitlossreport.jsx
│           ├── reports.jsx
│           ├── resetpassword.jsx
│           ├── salesreport.jsx
│           ├── sidebar.jsx
│           └── signup.jsx
├── server/                         # Express 5 + Mongoose backend
│   ├── .env.example
│   ├── index.js                    # Express app, CORS credentials, routes, MongoDB connection
│   ├── package.json
│   ├── middlewares/
│   │   ├── Authmiddleware.js       # Verifies JWT cookie/header + user role + DB existence
│   │   └── Adminmiddleware.js      # Verifies JWT cookie/header + admin role + DB existence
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
│       ├── genieroutes.js
│       ├── productroutes.js
│       └── userroutes.js
└── README.md
```

---

## Local Setup

### Prerequisites
* Node.js (v18+ recommended) and npm
* Python 3.11+
* A MongoDB Atlas connection URI
* A Google Gemini API key and a Gmail App Password (for OTP password resets)

### 1. AI Service Setup (`ai-service/`)
```sh
cd ai-service
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```
Copy `ai-service/.env.example` to `ai-service/.env` and fill in your values:
```env
GEMINI_API_KEY=your_gemini_api_key_here
MONGODB_URI=your_mongodb_connection_string
GEMINI_MODEL=gemini-3.5-flash-lite
INTERNAL_API_SECRET=your_shared_internal_secret
AI_SERVICE_URL=http://127.0.0.1:8000
```
Start the FastAPI service:
```sh
.venv/bin/uvicorn main:app --reload --port 8000
```

### 2. Backend Setup (`server/`)
```sh
cd server
npm install
```
Copy `server/.env.example` to `server/.env` and fill in your values:
```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_random_jwt_secret
PORT=5001
CLIENT_URL=http://localhost:5173
AI_SERVICE_URL=http://127.0.0.1:8000
INTERNAL_API_SECRET=your_shared_internal_secret
EMAIL_USER=your_gmail_address@gmail.com
EMAIL_PASS=your_gmail_app_password
```
Start the Express server:
```sh
npm start
```
*(Or `nodemon index.js` during development.)*

### 3. Frontend Setup (`client/`)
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

| Group | Endpoints | Auth / Protection |
| :--- | :--- | :--- |
| **Auth & Password Reset** | `POST /signup`, `POST /login`, `POST /logout`, `GET /me`, `PUT /update`, `POST /forgot-password/send-otp`, `POST /forgot-password/verify-otp`, `POST /forgot-password/reset` | Cookie JWT (`GET /me`, `authMiddleware` on `/update`), public/session-scoped on `/forgot-password/*` |
| **Inventory** | `POST /addproduct`, `GET /getallproducts/:userid`, `DELETE /deleteproduct/:id`, `GET /getproductsales/:userid` | `authMiddleware` (`role: 'user'`) |
| **Customers** | `POST /addcustomer`, `GET /getallcustomers/:userid`, `DELETE /deletecustomer/:id` | `authMiddleware` (`role: 'user'`) |
| **Billing** | `POST /generatebill/:userid`, `GET /getbillno/:userid`, `GET /getnoofbills/:customerid`, `GET /getallbills/:userid` | `authMiddleware` (`role: 'user'`) |
| **Analytics & KPIs** | `GET /sales/:userid/:date`, `GET /productsales/:userid/:productid`, `GET /getproducts/:userid`, `GET /productanalytics/:userid`, `GET /dashboard-summary/:userid` | `authMiddleware` (`role: 'user'`) |
| **Genie AI Gateway** | `POST /genie/chat`, `POST /genie/voice-bill`, `POST /genie/voice-learn`, `POST /genie/insights` | `authMiddleware` (`role: 'user'`) + `X-Internal-Key` |
| **FastAPI AI Service** | `GET /health`, `POST /chat`, `POST /voice-bill`, `POST /voice-learn`, `POST /insights` | `X-Internal-Key` (`INTERNAL_API_SECRET`) |
| **Admin** | `GET /admin/users`, `DELETE /admin/users/:userid` | `adminMiddleware` (`role: 'admin'`) |

---

## Roadmap
* **Public Cloud Deployment:** Deploy the Python FastAPI AI service (Render), Express backend (Render), React client (Vercel), and MongoDB Atlas for live public access
* **Future Hardening:** Automated API integration tests and endpoint rate limiting on authentication/OTP routes

---

## Author
**Greeshmanth**
* B.Tech Computer Science & Engineering (2024–2028)
* Full-Stack MERN & Agentic AI Developer
