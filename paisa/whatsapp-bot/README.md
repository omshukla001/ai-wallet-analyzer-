# Paisa WhatsApp Bot

Sends you daily money summaries, warnings, and AI analysis via WhatsApp.

## Setup (15 minutes)

### Step 1 — Twilio free account
1. Go to twilio.com - Sign up free
2. Go to Messaging - Try it out - Send a WhatsApp message
3. Follow the sandbox instructions (send "join <word>" from your phone to activate)
4. Note your Account SID, Auth Token, and sandbox number (+1 415 523 8886)

### Step 2 — ngrok (expose local server to internet)
```bash
# Install ngrok from ngrok.com
ngrok http 3001
# Copy the https://xxxx.ngrok.io URL
```

### Step 3 — Set Twilio webhook
In Twilio console - Messaging - Sandbox settings:
Set "When a message comes in" to: `https://xxxx.ngrok.io/webhook`

### Step 4 — Configure .env
```bash
cp .env.example .env
# Fill in your values
```

### Step 5 — Start bot
```bash
cd whatsapp-bot
npm install
npm start
```

## WhatsApp Commands

| You send | Bot replies |
|---|---|
| `summary` | Full balance + top spending |
| `today` | Today's transactions |
| `week` | This week's report |
| `balance` | Just the balance number |
| `left` | Daily budget remaining |
| `rules` | 50/30/20 check |
| `fund` | Emergency fund needed |
| `analyse` | AI money strategy |
| `help` | All commands |

## Scheduled Messages
- **8:00 AM** - Morning summary
- **9:00 PM** - Evening check + low balance alert
- **Every 6 hours** - Overspend category warnings
- **Sunday 10 AM** - Weekly report
- **1st of month** - Monthly recap + new targets
