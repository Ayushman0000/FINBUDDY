# FinBuddy — Full‑Stack (Node.js + SQLite + HTML/CSS/JS)

A production‑ready student/freelancer finance app. UPI‑first UX, INR formatting, budgets, goals, invoices (PDF), CSV export, auth, and file uploads.

## Features
- Register/Login (JWT in httpOnly cookie)
- Expenses: add with receipt image, list, delete, export CSV
- Budgets: daily/weekly/monthly
- Goals: progress with quick +₹500/−₹500
- Invoices: save + download PDF
- Pastel responsive UI with dark mode (no frameworks)
- SQLite DB (one file), secure headers via Helmet, rate limiting

## Quick start
```bash
npm install
cp .env.example .env
# edit .env (set JWT_SECRET)
npm run dev
# open http://localhost:8080
```
Build/host anywhere that runs Node.js (Render, Railway, Fly.io, VPS).

## Project structure
```
server.js
finbuddy.sqlite (auto created)
public/
  index.html
  dashboard.html
  css/styles.css
  js/{auth.js,api.js,dashboard.js}
uploads/
```

## Notes
- Payment integrations (UPI/Paytm/GPay) are placeholders you can wire with provider webhooks to /api.
- AI tips are heuristics; replace with an API call to your LLM provider using recent expenses.
