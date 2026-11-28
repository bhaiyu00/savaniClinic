# Savani Clinic

Next.js App Router clinic management system with MongoDB persistence and Socket.IO real-time updates.

## Requirements

- Node.js 20.9 or newer
- MongoDB connection string

## Local development

1. Install dependencies: `npm install`
2. Set `MONGODB_URI` in your local `.env` file. See `.env.example` for the required variable and optional service settings.
3. Start the application: `npm run dev`

The application uses MongoDB only. It stops during startup if `MONGODB_URI` is missing or the database cannot be reached; it does not fall back to local storage.

## Production

- Build: `npm run build`
- Start: `npm start`

AI Studio reference: https://ai.studio/apps/be803605-2555-4762-97a4-1911f90c6afe
