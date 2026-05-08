# AI Wallet Analyzer (Paisa)

A React Native (Expo) personal finance app that automatically reads SMS bank alerts, parses transactions, and provides AI-powered spending insights.

## Features

- **Auto SMS Parsing** — Reads bank/UPI SMS messages and extracts transactions automatically
- **AI Finance Coach** — Get personalized spending advice powered by AI
- **Analytics Dashboard** — Visual charts for spending by category, month, and merchant
- **Budget Tracking** — Set and monitor budgets with alerts
- **Subscription Detection** — Automatically identifies recurring charges
- **CSV/PDF Import** — Import bank statements manually
- **WhatsApp Bot** — Get daily finance summaries via WhatsApp
- **Export** — Export transactions as CSV

## Tech Stack

- React Native + Expo (SDK 52)
- Expo Router (file-based navigation)
- Expo SQLite (local database)
- React Native Gifted Charts
- WhatsApp bot via Node.js server

## Project Structure

```
paisa/
├── app/              # Screens (Expo Router)
│   ├── index.jsx     # Home / dashboard
│   ├── analytics.jsx # Charts & insights
│   ├── scan.jsx      # SMS scanner
│   ├── transactions.jsx
│   ├── add.jsx       # Manual transaction entry
│   ├── rules.jsx     # Auto-categorization rules
│   ├── strategy.jsx  # AI investment strategy
│   └── settings.jsx
├── components/       # Reusable UI components
├── utils/            # Business logic
│   ├── smsParser.js  # SMS parsing engine
│   ├── ai.js         # AI integration
│   ├── financeCoach.js
│   ├── analytics.js
│   ├── budgets.js
│   ├── subscriptions.js
│   └── csvParser.js
├── db/               # SQLite database layer
├── whatsapp-bot/     # WhatsApp notification bot
└── assets/           # Icons and images
```

## Getting Started

### Prerequisites

- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)
- Android Studio or physical Android device

### Install

```bash
cd paisa
npm install
```

### Run

```bash
npm start          # Start Expo dev server
npm run android    # Run on Android
```

### WhatsApp Bot

```bash
cd paisa/whatsapp-bot
cp .env.example .env   # Fill in your credentials
npm install
node server.js
```

## Permissions

The app requires SMS read permission on Android to auto-detect transactions.

## License

MIT
