import figlet from 'figlet';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOG_FILE = path.join(__dirname, '..', 'logs', 'process.log');

const logsDir = path.dirname(LOG_FILE);
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const colors = {
  reset: '\x1b[0m',
  success: '\x1b[32m',
  error: '\x1b[31m',
  info: '\x1b[36m',
  taskInProgress: '\x1b[33m',
  accountName: '\x1b[1;37m',
  menuTitle: '\x1b[1;36m',
  header: '\x1b[1;37m',
  headerText: '\x1b[1;34m',
  dim: '\x1b[2m',
};

function writeToFile(message) {
  try {
    fs.appendFileSync(LOG_FILE, message + '\n');
  } catch {}
}

function getFullTimestamp() {
  return new Date().toISOString().replace('T', ' ').substring(0, 19);
}

export class AccountManager {
  constructor() {
    this.accountStats = new Map();
    this.lastActiveHandle = null;
  }

  updateAccount(handle, stats) {
    const existing = this.accountStats.get(handle) || {};
    this.accountStats.set(handle, { ...existing, ...stats });
    this.lastActiveHandle = handle;
  }

  getAccount(handle) {
    return this.accountStats.get(handle);
  }

  getAllAccounts() {
    return [...this.accountStats.entries()];
  }

  getLastActiveAccount() {
    if (this.lastActiveHandle && this.accountStats.has(this.lastActiveHandle)) {
      return [this.lastActiveHandle, this.accountStats.get(this.lastActiveHandle)];
    }
    const entries = [...this.accountStats.entries()];
    return entries.length > 0 ? entries[0] : null;
  }
}

export class Dashboard {
  constructor(accountManager, config = {}) {
    this.accountManager = accountManager;
    this.colors = colors;
    this.refreshInterval = config.refreshInterval || 1000;
    this.maxMessages = config.maxMessages || 20;
    this.lastRender = 0;
    this.renderTimeout = null;
    this.debugMessages = [];
    this.currentAccount = 0;
    this.totalAccounts = 0;
    this.nextProcess = '~';
    this.totalProxies = 0;
    this.accountProxyStatus = new Map();
    this.globalProxyStatus = { working: 0, blocked: 0, total: 0 };

    this.isRendering = false;
    this.pendingRender = false;
    this.messageQueue = [];

    this.loopEnabled = false;
    this.loopCountdownEnd = null;
    this._loopTimer = null;
  }

  addDebugMessage(message, logType = 'INFO') {
    const fullTimestamp = getFullTimestamp();
    const fileLogLine = `[${fullTimestamp}] [${logType}] ${message}`;
    writeToFile(fileLogLine);
    this.messageQueue.push({ message, logType });
    this.processMessageQueue();
  }

  processMessageQueue() {
    while (this.messageQueue.length > 0) {
      const { message, logType } = this.messageQueue.shift();
      const formattedMessage = this.formatLogMessage(message, logType);
      this.debugMessages.push(formattedMessage);
      if (this.debugMessages.length > this.maxMessages) {
        this.debugMessages.shift();
      }
    }

    this.renderDashboard();
  }

  formatLogMessage(message, logType) {
    const { colors } = this;

    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');
    const timeOnly = `${hours}:${minutes}:${seconds}`;

    let colorCode;
    let typeLabel;
    switch (logType) {
      case 'DONE':
        colorCode = colors.success;
        typeLabel = '[DONE]';
        break;
      case 'FAIL':
        colorCode = colors.error;
        typeLabel = '[FAIL]';
        break;
      case 'WARN':
        colorCode = colors.taskInProgress;
        typeLabel = '[WARN]';
        break;
      default:
        colorCode = colors.info;
        typeLabel = '[INFO]';
    }

    const isSingleMode = this.totalAccounts <= 1 || this.totalProxies <= 1;
    const maxMessageLen = isSingleMode ? 120 : 70;

    let displayMessage = message;
    if (!message.includes('https://') && message.length > maxMessageLen) {
      displayMessage = `${message.substring(0, maxMessageLen)}...`;
    }

    return `${colors.dim}[${timeOnly}]${colors.reset} ${colorCode}${typeLabel}${colors.reset} ${displayMessage}`;
  }

  formatAccountEntry(index, displayAccounts, colors) {
    let handle, stats, proxyStatus;

    if (index < displayAccounts.length) {
      [handle, stats] = displayAccounts[index];
      proxyStatus = (this.accountProxyStatus.get(handle) || '-').padEnd(11);
    } else {
      handle = 'Waiting...';
      stats = { points: 0, progress: 'Queued', index: 0 };
      proxyStatus = '-'.padEnd(11);
    }

    const displayIndex = stats.index || (index + 1);
    const accNum = String(displayIndex).padStart(2, ' ');
    const handleStr = handle.padEnd(20);
    const pointsValue = stats?.points ?? 0;
    const pointsStr = `${pointsValue} pts`.padEnd(15);
    const statusStr = (stats?.status || '-').padEnd(13);
    const progressStr = (stats?.progress || '-').padEnd(22);

    return `${colors.info} ${accNum}   ${handleStr}${pointsStr}${proxyStatus}${statusStr}${progressStr}${colors.reset}`;
  }

  getStatusColor(status) {
    const { colors } = this;
    switch (status) {
      case 'Active':
      case 'Running':
      case 'Complete':
      case 'Success':
        return colors.success;
      case 'Error':
      case 'Failed':
      case 'Blocked':
        return colors.error;
      case 'Starting':
      case 'Processing':
      case 'Logging In':
      case 'Tasks':
        return colors.taskInProgress;
      case 'Idle':
      case 'Waiting':
      case 'Skipped':
        return colors.info;
      default:
        return colors.reset;
    }
  }

  getBanner() {
    const { colors } = this;
    const banner = figlet.textSync('    NoDrops-SChain', {
      font: 'Slant',
      horizontalLayout: 'default',
      verticalLayout: 'default',
    });
    let output = [];
    output.push(`${colors.headerText}${banner}${colors.reset}`);
    output.push('');
    output.push(`${colors.headerText}\t\t\t\t    SimpleChain Task Automation${colors.reset}`);
    output.push('');
    return output.join('\n');
  }

  formatTime() {
    const now = new Date();
    let hours = now.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');
    return `${hours}:${minutes}:${seconds} ${ampm}`;
  }

  truncate(text, maxLength = 40) {
    if (!text || text.length <= maxLength) return text || 'N/A';
    return `${text.substring(0, maxLength - 3)}...`;
  }

  renderDashboard() {
    if (this.isRendering) {
      this.pendingRender = true;
      return;
    }

    const now = Date.now();
    const timeSinceLastRender = now - this.lastRender;
    const effectiveInterval = this.messageQueue.length > 0 ? 500 : this.refreshInterval;

    if (timeSinceLastRender < effectiveInterval) {
      if (this.renderTimeout) {
        clearTimeout(this.renderTimeout);
      }
      this.renderTimeout = setTimeout(() => {
        this.actualRender();
      }, effectiveInterval - timeSinceLastRender);
      return;
    }
    this.actualRender();
  }

  actualRender() {
    this.isRendering = true;
    this.pendingRender = false;
    this.lastRender = Date.now();

    let output = [];
    const { colors } = this;
    const accounts = [...this.accountManager.accountStats.entries()];

    if (accounts.length === 0) {
      output.push('\x1b[2J\x1b[H');
      output.push(this.getBanner());
      output.push(`${colors.header} ${this.formatTime()}${colors.reset}`);
      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
      output.push(`${colors.header} Activity Logs:${colors.reset}`);
      output.push('');

      if (this.debugMessages.length > 0) {
        this.debugMessages.forEach((msg) => {
          output.push(` ${msg}`);
        });
      } else {
        output.push(` ${colors.info}Loading accounts... Please wait.${colors.reset}`);
      }

      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
      console.log(output.join('\n'));

      this.isRendering = false;
      if (this.pendingRender) {
        this.renderDashboard();
      }
      return;
    }

    const hasMultipleAccounts = this.isMultipleAccounts();

    if (hasMultipleAccounts) {
      output.push('\x1b[2J\x1b[H');
      output.push(this.getBanner());

      const completedAccounts = accounts.filter(([, stats]) =>
        ['Complete', 'Done', 'Error', 'Failed', 'Success'].includes(stats?.status)
      );

      const MAX_DISPLAY = 20;

      const getPriority = (status) => {
        const s = (status || '').toLowerCase();
        if (['starting', 'processing', 'logging in', 'tasks', 'running'].some(k => s.includes(k))) return 1;
        if (['waiting', 'idle', 'queued', 'retrying'].some(k => s.includes(k))) return 2;
        if (['complete', 'done', 'success', 'error', 'failed'].some(k => s.includes(k))) return 3;
        return 4;
      };

      accounts.sort((a, b) => {
        const prioA = getPriority(a[1].status);
        const prioB = getPriority(b[1].status);
        if (prioA !== prioB) return prioA - prioB;
        return (a[1].index || 999) - (b[1].index || 999);
      });

      const displayAccounts = accounts.slice(0, MAX_DISPLAY);
      const completedCount = completedAccounts.length;
      const headerLeft = ` ${this.formatTime()}`;
      const proxyText = this.totalProxies > 0
        ? `Proxies T/W/B: ${this.totalProxies}/${this.globalProxyStatus.working}/${this.globalProxyStatus.blocked}`
        : 'Proxy: No Proxy Mode';
      const loopStatusText = this.getLoopStatusText();
      const loopColor = this.loopCountdownEnd ? colors.taskInProgress : (this.loopEnabled ? colors.success : colors.dim);
      const headerRight = `Accounts Processed: ${completedCount}/${this.totalAccounts} `;

      const segments = [headerLeft];
      if (proxyText) segments.push(proxyText);
      segments.push(loopStatusText);
      segments.push(headerRight);

      const totalLen = segments.reduce((sum, s) => sum + s.length, 0);
      const gaps = segments.length - 1;
      const totalPad = Math.max(0, 98 - totalLen);
      const padPerGap = Math.floor(totalPad / gaps);
      const extraPad = totalPad % gaps;

      let statusLine = `${colors.header}${segments[0]}`;
      for (let si = 1; si < segments.length; si++) {
        const pad = padPerGap + (si <= extraPad ? 1 : 0);
        if (segments[si] === loopStatusText) {
          statusLine += `${' '.repeat(pad)}${loopColor}${segments[si]}${colors.reset}${colors.header}`;
        } else {
          statusLine += `${' '.repeat(pad)}${segments[si]}`;
        }
      }
      statusLine += `${colors.reset}`;
      output.push(statusLine);
      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
      output.push('');

      const headerLine = ` ${colors.header} #   Address             Points         Proxy      Status       Progress${colors.reset}`;
      const separatorLine = `${colors.header}${'-'.repeat(98)}${colors.reset}`;

      output.push(headerLine);
      output.push(separatorLine);

       const displayCount = Math.min(this.totalAccounts, MAX_DISPLAY);

       for (let i = 0; i < displayCount; i++) {
         const accountEntry = this.formatAccountEntry(i, displayAccounts, colors);
         output.push(accountEntry);
       }

      if (this.totalAccounts > MAX_DISPLAY) {
        const remaining = this.totalAccounts - MAX_DISPLAY;
        output.push(`${colors.dim}      ... and ${remaining} more account(s) ${colors.reset}`);
      }

      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
    } else {
      const lastActive = this.accountManager.getLastActiveAccount();
      if (!lastActive) {
        this.isRendering = false;
        return;
      }

      const [handle, stats] = lastActive;
      output.push('\x1b[2J\x1b[H');
      output.push(this.getBanner());

      const accountIndex = accounts.findIndex(([h]) => h === handle);
      const displayIndex = stats?.index || (accountIndex >= 0 ? accountIndex + 1 : 1);
      const accountPart = `Account ${displayIndex}/${this.totalAccounts} - ${this.formatTime()}`;

      const loopStatusText = this.getLoopStatusText();
      const loopColor = this.loopCountdownEnd ? colors.taskInProgress : (this.loopEnabled ? colors.success : colors.dim);
      const proxyText = this.totalProxies > 0
        ? `Proxies T/W/B: ${this.totalProxies}/${this.globalProxyStatus.working}/${this.globalProxyStatus.blocked}`
        : 'Proxy: No Proxy Mode';

      const totalLen = accountPart.length + proxyText.length + loopStatusText.length;
      const totalPad = Math.max(4, 98 - totalLen);
      const leftPad = Math.floor(totalPad / 2);
      const rightPad = totalPad - leftPad;

      const headerLine = `${colors.header}${accountPart}${' '.repeat(leftPad)}${proxyText}${' '.repeat(rightPad)}${loopColor}${loopStatusText}${colors.reset}`;
      output.push(headerLine);
      output.push('');

      output.push(`${colors.info}Address        : ${colors.accountName}${handle}${colors.reset}`);

      if (stats && stats.points !== undefined) {
        output.push(`${colors.info}Points         : ${colors.success}${stats.points} pts${colors.reset}`);
      } else {
        output.push(`${colors.info}Points         : ${colors.taskInProgress}Loading...${colors.reset}`);
      }

      if (this.globalProxyStatus) {
        const { working, blocked, total } = this.globalProxyStatus;
        output.push(`${colors.info}Proxies        : ${colors.success}${working} Working${colors.reset}, ${colors.error}${blocked} Blocked${colors.reset} (Total: ${total})`);
      }

      if (stats && stats.progress) {
        output.push(`${colors.info}Progress       : ${colors.taskInProgress}${stats.progress}${colors.reset}`);
      }

      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
      output.push(`${colors.header} Activity Logs:${colors.reset}`);
      output.push('');

      if (this.debugMessages.length > 0) {
        this.debugMessages.forEach((msg) => {
          output.push(` ${msg}`);
        });
      } else {
        output.push(` ${colors.info}Waiting for activity...${colors.reset}`);
      }

      output.push('');
      output.push(`${colors.header}${'═'.repeat(98)}${colors.reset}`);
    }

    console.log(output.join('\n'));

    this.isRendering = false;
    if (this.pendingRender) {
      this.renderDashboard();
    }
  }

  setTotalAccounts(count) {
    this.totalAccounts = count;
  }

  setTotalProxies(count) {
    this.totalProxies = count;
  }

  setProxyStatus(handle, status) {
    this.accountProxyStatus.set(handle, status);
  }

  setGlobalProxyStatus(status) {
    this.globalProxyStatus = status;
  }

  isMultipleAccounts() {
    // Show single-account view when no proxies (sequential execution)
    // or when only 1 account total
    if (this.totalProxies === 0) return false;
    return this.totalAccounts > 1;
  }

  setLoopState(enabled, countdownMs = 0) {
    this.loopEnabled = enabled;

    if (this._loopTimer) {
      clearInterval(this._loopTimer);
      this._loopTimer = null;
    }

    if (enabled && countdownMs > 0) {
      this.loopCountdownEnd = Date.now() + countdownMs;
      this._loopTimer = setInterval(() => {
        if (Date.now() >= this.loopCountdownEnd) {
          clearInterval(this._loopTimer);
          this._loopTimer = null;
          this.loopCountdownEnd = null;
        }
        this.renderDashboard();
      }, 1000);
    } else {
      this.loopCountdownEnd = null;
    }
  }

  getLoopStatusText() {
    if (!this.loopEnabled) {
      return 'Loop: Disabled';
    }

    if (this.loopCountdownEnd && Date.now() < this.loopCountdownEnd) {
      const remaining = this.loopCountdownEnd - Date.now();
      const hours = Math.floor(remaining / 3600000);
      const minutes = Math.floor((remaining % 3600000) / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      const timeStr = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
      return `Loop: ${timeStr}`;
    }

    return 'Loop: Enabled ';
  }

  clearLog() {
    try {
      fs.writeFileSync(LOG_FILE, '');
    } catch {}
  }

  resetForNewLoop() {
    this.accountManager.accountStats.clear();
    this.accountManager.lastActiveHandle = null;
    this.debugMessages = [];
    this.messageQueue = [];
    this.accountProxyStatus.clear();
    this.currentAccount = 0;
  }
}

export function createLogger(dashboard) {
  return {
    info: (message, prefix = '') => {
      const msg = prefix ? `[${prefix}] ${message}` : message;
      if (dashboard) {
        dashboard.addDebugMessage(msg, 'INFO');
      } else {
        const timestamp = getFullTimestamp();
        console.log(`[${timestamp}] [INFO] ${msg}`);
        writeToFile(`[${timestamp}] [INFO] ${msg}`);
      }
    },
    success: (message, prefix = '') => {
      const msg = prefix ? `[${prefix}] ${message}` : `${message}`;
      if (dashboard) {
        dashboard.addDebugMessage(msg, 'DONE');
      } else {
        const timestamp = getFullTimestamp();
        console.log(`[${timestamp}] [DONE] ${msg}`);
        writeToFile(`[${timestamp}] [DONE] ${msg}`);
      }
    },
    warn: (message, prefix = '') => {
      const msg = prefix ? `[${prefix}] ${message}` : `${message}`;
      if (dashboard) {
        dashboard.addDebugMessage(msg, 'WARN');
      } else {
        const timestamp = getFullTimestamp();
        console.log(`[${timestamp}] [WARN] ${msg}`);
        writeToFile(`[${timestamp}] [WARN] ${msg}`);
      }
    },
    error: (message, prefix = '') => {
      const msg = prefix ? `[${prefix}] ${message}` : `${message}`;
      if (dashboard) {
        dashboard.addDebugMessage(msg, 'FAIL');
      } else {
        const timestamp = getFullTimestamp();
        console.log(`[${timestamp}] [FAIL] ${msg}`);
        writeToFile(`[${timestamp}] [FAIL] ${msg}`);
      }
    },
    debug: (message, prefix = '') => {
      const msg = prefix ? `[${prefix}] ${message}` : message;
      const timestamp = getFullTimestamp();
      writeToFile(`[${timestamp}] [DEBUG] ${msg}`);
    },
  };
}

export function createDashboard() {
  const accountManager = new AccountManager();
  return new Dashboard(accountManager, { maxMessages: 20 });
}
