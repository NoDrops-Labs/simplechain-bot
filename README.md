# SimpleChain Bot

Automated bot for SimpleChain task automation with support for multi-account, proxy rotation, and concurrent processing.

> 💡 **Join Our Community**: For updates, support, and discussions, join our Telegram channel: [@NoDrops](https://t.me/NoDrops)

## Features

- 🔐 **Wallet Authentication** - SIWE (Sign-In With Ethereum) authentication
- 🔑 **Token Caching** - JWT token caching with expiration handling
- 🤖 **Task Automation** - Auto-complete daily check-in, visit website, and all available tasks
- 👥 **Multi-Account** - Process multiple accounts with pool-based concurrency
- 🔄 **Proxy Support** - HTTP, HTTPS, SOCKS4, and SOCKS5 proxies with rotation
- 🛡️ **Smart Proxy Management** - Gradual blocking, failure tracking, and automatic fallback
- 📊 **TUI Dashboard** - Real-time monitoring with loop countdown and proxy statistics
- ⏱️ **Smart Delays** - Random delays between accounts to avoid rate limiting
- 🔁 **Loop Mode** - Schedule automatic reruns

## Requirements

- **[SimpleChain Account](https://task.simplechain.com?inviteCode=9v5svp9fe34)** - Register and connect social accounts
- **Node.js** v18 or higher
- **npm** (Node Package Manager)
- **Private Keys** - Ethereum wallet private keys
- **Twitter/Discord/Telegram** - Connect at least one social account for task eligibility
- **Proxies** (Optional but recommended for multiple accounts)

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Interactive Setup (Recommended)

Run the interactive setup wizard to configure everything:

```bash
npm run setup
```

The setup wizard will guide you through:
- **Config.js** - Bot behavior settings (debug mode, loop, retries, fallback options)
- **.env** - Private keys and invite code (comma or space separated)
- **proxies.txt** - Proxy list (comma or space separated, optional)

### 3. Manual Configuration (Alternative)

If you prefer manual setup:

**Create `.env` file:**

```env
# Private Keys (numbered format)
PK_1=0x...your_private_key_1
PK_2=0x...your_private_key_2
PK_3=0x...your_private_key_3

# Optional: Invite code for new accounts
INVITE_CODE=your_invite_code
```

**Edit `proxies.txt`:**

```
http://user:pass@proxy1.com:8080
socks5://user:pass@proxy2.com:1080
socks4://proxy3.com:1080
```

**Supported formats:**
- HTTP: `http://user:pass@host:port` or `http://host:port`
- HTTPS: `https://user:pass@host:port` or `https://host:port`
- SOCKS5: `socks5://user:pass@host:port` or `socks5://host:port`
- SOCKS4: `socks4://user:pass@host:port` or `socks4://host:port`

### 4. Run the Bot

```bash
npm start
```

## How It Works

### Processing Flow

1. **Login** - Authenticates with SimpleChain API (or uses cached token)
2. **User Info** - Fetches current points and task status
3. **Daily Check-in** - Performs daily check-in if not done today
4. **Tasks** - Completes available tasks (visit website, etc.)
5. **Summary** - Shows final points and stats
6. **Loop** - Waits until next run (if enabled)

### Token Caching

- Tokens are cached in `data/data.json`
- JWT expiration is parsed to determine validity
- Valid tokens skip the login API call entirely
- Tokens auto-refresh when expired

### Pool-Based Concurrency

The bot uses a **proxy pool** for maximum efficiency:
- **10 proxies, 50 accounts** → 10 accounts run concurrently
- When one account finishes, its proxy is **immediately** reassigned
- Random 3-10 second delay between account completions

**Advanced ProxyPool Features:**
- Gradual blocking after 3 consecutive failures
- Success tracking resets failure counters
- Wait queue when all proxies are busy
- Force-block mechanism after max account retries
- Automatic fallback to direct connection (if enabled in config)

## Configuration

Edit `config.js` to customize bot behavior:

```javascript
export default {
  debug: false,            // Verbose logging
  enableLoop: false,       // Run continuously
  loopDelay: 720,          // Minutes between cycles
  
  retry: {
    maxProxyRetries: 3,    // Max proxy rotation attempts
    maxApiRetries: 3,      // Max API retry attempts
  },
  
  fallback: {
    noProxyOnExhausted: true, // Fallback to direct connection when proxies exhausted
  },
  
  delays: {
    betweenAccounts: 3000,     // Min delay between accounts (ms)
    betweenAccountsMax: 10000, // Max delay between accounts (ms)
    afterTaskComplete: 2000,   // Delay after task completion (ms)
    afterError: 5000,          // Delay after error (ms)
  },
};
```

**Note:** All tasks (daily check-in, visit website, task completion) are always enabled.

**Configuration Notes:**
- Setup wizard defaults `noProxyOnExhausted` to `false`, but config.js defaults to `true`
- The `delays` section cannot be configured via setup wizard (hardcoded values)

## Data Storage

| Path | Purpose |
|------|---------|
| `.env` | Private keys (PK_N) and invite code |
| `proxies.txt` | Proxy list |
| `logs/process.log` | Activity logs |
| `data/data.json` | Cached tokens and account state |
| `data/bot.lock` | Process lock file |

## Utility Scripts

Manage bot data and logs easily with these npm scripts:

```bash
npm start              # Run the bot
npm run setup          # Interactive setup wizard
npm run clear-log      # Clear log file
npm run clear-data     # Clear account data
npm run check-config   # Check configuration status
npm run check-log      # Display log file
npm run check-data     # Show account summary
```

## Troubleshooting

| Issue | Solution |
|-------|----------|
| No accounts loaded | Check `.env` for PK_1, PK_2, etc. |
| Proxy connection failed | Verify proxy format includes protocol (http://, socks5://, etc.) |
| Login failed | Token may be expired, will auto-refresh on next run |
| All proxies blocked | Add more proxies or wait for cooldown |
| Another instance running | Remove `data/bot.lock` if previous run crashed |

## Project Structure

```
simplechain-bot-ori/
├── index.js              # CLI entry point
├── config.js             # Configuration
├── package.json          # Dependencies
├── .env                  # Private keys (not committed)
├── .env.example          # Environment template
├── .gitignore            # Git ignore rules
├── proxies.txt           # Proxy list
├── src/
│   ├── app.js           # Main orchestration loop
│   ├── ui.js            # TUI dashboard
│   ├── core/
│   │   └── api.js       # API client (got-scraping)
│   ├── services/
│   │   ├── auth.js      # SIWE authentication
│   │   └── tasks.js     # Task automation
│   └── utils/
│       ├── helper.js    # ProxyPool, data persistence
│       ├── logger.js    # Logging system
│       └── setup.js     # Interactive setup wizard
├── data/
│   ├── data.json        # Account state (auto-generated)
│   └── bot.lock         # Process lock (auto-generated)
└── logs/
    └── process.log      # Runtime logs (auto-generated)
```

## API Endpoints

Based on `scrape.md` documentation:

- `POST /api/v1/get/nonce` - Get nonce for signing
- `POST /api/v1/login` - Login with signature
- `GET /api/v1/user/get/info` - Get user info
- `GET /api/v1/task/list` - Get task list
- `GET /api/v1/task/public/list` - Get public task list
- `GET /api/v1/campaign/checkin/status` - Check-in status
- `GET /api/v1/campaign/checkin/history` - Get check-in history
- `POST /api/v1/campaign/checkin` - Perform check-in
- `POST /api/v1/task/complete` - Complete task
- `POST /api/v1/task/claim` - Claim task rewards

## Notes

- **Account Setup**: Register at [https://task.simplechain.com?inviteCode=9v5svp9fe34](https://task.simplechain.com?inviteCode=9v5svp9fe34) and connect Twitter, Discord, or Telegram for task eligibility
- **Daily Limits**: Check-in resets at 00:00 UTC
- **Concurrency**: Based on proxy count (1 account at a time without proxies)
- **Delays**: Random 3-10s delay between accounts to avoid rate limiting
- **Token Cache**: Stored locally, never shared or uploaded
- **Social Binding**: Some tasks require Twitter/Telegram/Discord binding (manual setup on dashboard)
- **Proxy Blocking**: Proxies are blocked after 3 consecutive failures, can be force-blocked after max retries
- **Dashboard**: Shows Total/Working/Blocked proxy statistics and loop countdown timer

## Disclaimer

This tool is for educational and testing purposes only. Use at your own risk. The authors are not responsible for any consequences resulting from the use of this software.

## Support the Project

If this project has been helpful to you, consider supporting its development with donations:

| Network | Address |
|---------|---------|
| **EVM** | `0xfD1847bFAA92fb8c0d100b207d377490C5acd34c` |
| **SOL** | `BBZjp11sJNvekXZEBhhYDro9gsyyhEKXXcfEEub5ubje` |
| **TON** | `UQDoLQNF-nt9CFOHBs9mQqxH9YJKrZ6mFPbAeHH8Jo9xIGCb` |
| **SUI** | `0x79672047f5e2fa0c4db3e4278f80b9ac504b2858c6d82d63f833fbdcc6805175` |
| **TRX** | `TUq1ijVy3rwm9f66ohPhDVbD3dDd3Astfx` |

## License

This project is licensed under the [MIT License](LICENSE).
