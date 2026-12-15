# SISTEM MANAJEMEN RT (RT Connect)

A modern, fullstack management system for local neighbor associations (RT) built with React, Tailwind CSS, and Google Sheets as the backend.

## 🚀 Features
- **Dashboard**: Visual statistics for citizen demographics and finance.
- **Citizen Management**: Full CRUD for all mandatory population fields.
- **Financial Module**: Track income (fees, donations) and expenses with automatic balance calculation.
- **Public Complaints**: Citizens can submit reports with status tracking.
- **Service Portals**: Digitally request certificates and letters with QR Code validation.
- **Multi-role Access**: Granular permissions (Admin, Head of RT, Treasurer, Secretary, Citizen).

## 🛠️ Tech Stack
- **Frontend**: React 19, Vite, Tailwind CSS (v4), Recharts, Lucide React, Framer Motion.
- **Backend**: Google Apps Script (REST API).
- **Database**: Google Sheets.

## 📦 Deployment Instructions

### 1. Backend (Google Sheets)
Follow the detailed guide in [GOOGLE_APPS_SCRIPT.md](./GOOGLE_APPS_SCRIPT.md) to:
- Setup your Google Spreadsheet.
- Deploy the Apps Script code.
- Get your **Web App URL**.

### 2. Frontend Configuration
1. Open the **Secrets** panel in the development environment.
2. Add a new secret named `VITE_GAS_URL`.
3. Paste the **Web App URL** you got from Google Apps Script.
4. Restart the development server.

### 3. Vercel Deployment
To deploy this on Vercel:
1. Push this project to GitHub.
2. Link the repository to Vercel.
3. Add the `VITE_GAS_URL` environment variable in Vercel settings.
4. Vercel will automatically detect Vite and deploy.

## 🔑 Login Access (Mock/Initial)
- **Role Admin**: username `admin` / password `admin`
- **Other Roles**: Setup in the `Users` sheet of your spreadsheet.

---
*Created with ♥ for a better community management.*
