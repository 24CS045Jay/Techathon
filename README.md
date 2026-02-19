# Student Behavior Analysis Platform (Localhost Demo)

This repository contains a demo full-stack student behavior analysis platform (frontend + backend + ml-api simulator + database seed).

Overview
- Frontend: `index.html`, `styles.css`, `script.js` (Chart.js + Socket.IO client)
- Backend: `backend/` (Node.js + Express + Socket.IO + MongoDB)
- ML API: `ml-api/` (simple simulator that POSTs predictions to backend)
- Database helpers: `database/seed.js` to populate demo data

Quick start (Windows)

1. Install MongoDB and start it (or use a MongoDB Atlas URI).
2. Backend
   - Open a terminal in `backend` and install dependencies:

```powershell
cd backend
npm install
```

   - Copy `.env.example` to `.env` and edit if needed.

```powershell
copy .env.example .env
```

   - Start backend:

```powershell
npm start
```

3. (Optional) Seed demo data

```powershell
node database/seed.js
```

4. (Optional) Start ML simulator to send fake predictions

```powershell
cd ml-api
npm install
npm start
```

5. Open the frontend in browser:

Visit http://localhost:8080

Admin login
- Default admin credentials are in `backend/.env.example` (ADMIN_USER/ADMIN_PASS). Use `/api/auth/login` via the UI login form to obtain a token for CSV export.

Notes
- The backend serves the frontend static files so everything is accessible at `localhost:8080`.
- Environment variables: `MONGO_URI`, `PORT`, `ADMIN_USER`, `ADMIN_PASS`, `JWT_SECRET`
