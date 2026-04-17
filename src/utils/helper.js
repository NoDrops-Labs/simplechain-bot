import fs from 'fs';
import path from 'path';

const DATA_FILE = path.join(process.cwd(), 'data', 'data.json');

export function loadAccounts() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return {};
    }
    const data = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Failed to load accounts: ${error.message}`);
    return {};
  }
}

export function saveAccounts(accounts) {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(accounts, null, 2));
  } catch (error) {
    console.error(`Failed to save accounts: ${error.message}`);
  }
}

export function getAccount(accounts, address) {
  const key = address.toLowerCase();
  return accounts[key] || null;
}

export function updateAccount(accounts, address, data) {
  const key = address.toLowerCase();
  accounts[key] = {
    ...accounts[key],
    ...data,
    lastUpdated: new Date().toISOString(),
  };
  saveAccounts(accounts);
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function randomSleep(min, max) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return sleep(ms);
}

/**
 * ProxyPool - Enhanced proxy management with blocking/failure tracking
 * Based on patterns from Humanoid and InventMoney bots
 * 
 * Features:
 * - Acquire/release pattern for exclusive proxy assignment
 * - Gradual blocking (markFailed) vs immediate blocking (markBlocked)
 * - Success tracking to reset failure counters
 * - Wait queue for when all proxies are busy
 * - No-proxy mode support (sequential processing)
 */
export class ProxyPool {
  constructor(proxies = []) {
    this.proxies = proxies.map(url => ({
      url: this._normalizeProxy(url),
      busy: false,
      blocked: false,
      blockCount: 0,
      usageCount: 0,
      lastUsed: 0,
    }));
    this.waitQueue = [];
    this.noProxyMode = proxies.length === 0;
    this.MAX_BLOCK_COUNT = 3; // Block after 3 consecutive failures
  }

  /**
   * Normalize proxy URL format
   */
  _normalizeProxy(raw) {
    if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('socks')) {
      return raw;
    }
    return `http://${raw}`;
  }

  /**
   * Acquire a proxy from the pool (blocks until one is available)
   * @returns {Promise<string|null>} Proxy URL or null if no-proxy mode
   */
  async acquire() {
    if (this.noProxyMode) return null;

    // Find idle, non-blocked proxy
    const idle = this.proxies.find(p => !p.busy && !p.blocked);
    if (idle) {
      idle.busy = true;
      idle.usageCount++;
      idle.lastUsed = Date.now();
      return idle.url;
    }

    // Check if all proxies are blocked
    const allBlocked = this.proxies.every(p => p.blocked);
    if (allBlocked) {
      throw new Error('All proxies are blocked');
    }

    // Wait for a proxy to be released
    return new Promise((resolve) => {
      this.waitQueue.push(resolve);
    });
  }

  /**
   * Wait for a good proxy to become idle (used after max retries)
   * @param {number} idleMs - Required idle time in ms (default 30000)
   * @param {number} timeoutMs - Maximum wait time in ms (default 120000)
   * @returns {Promise<string|null>} Proxy URL or throws if timeout
   */
  async waitForGoodProxy(idleMs = 30000, timeoutMs = 120000) {
    if (this.noProxyMode) {
      return this.acquire();
    }

    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      const allBlocked = this.proxies.every(p => p.blocked);
      if (allBlocked) {
        throw new Error('All proxies are blocked - no good proxies available');
      }

      const now = Date.now();
      const goodProxy = this.proxies.find(p =>
        !p.blocked &&
        !p.busy &&
        (now - p.lastUsed) >= idleMs
      );

      if (goodProxy) {
        goodProxy.busy = true;
        goodProxy.usageCount++;
        goodProxy.lastUsed = now;
        return goodProxy.url;
      }

      await sleep(2000);
    }

    // Timeout - try to get ANY non-blocked proxy
    return this.acquire();
  }

  /**
   * Release a proxy back to the pool
   * @param {string|null} proxyUrl - Proxy URL to release
   */
  release(proxyUrl) {
    if (this.noProxyMode || proxyUrl === null) return;

    const proxy = this.proxies.find(p => p.url === proxyUrl);
    if (!proxy) return;

    proxy.lastUsed = Date.now();

    // If someone is waiting for a non-blocked proxy, give them this one
    if (!proxy.blocked && this.waitQueue.length > 0) {
      const nextResolve = this.waitQueue.shift();
      proxy.usageCount++;
      proxy.lastUsed = Date.now();
      nextResolve(proxy.url);
    } else {
      proxy.busy = false;
    }
  }

  /**
   * Mark a proxy as successful (resets block counter)
   * @param {string|null} proxyUrl - Proxy URL that succeeded
   */
  markSuccess(proxyUrl) {
    if (this.noProxyMode || proxyUrl === null) return;

    const proxy = this.proxies.find(p => p.url === proxyUrl);
    if (proxy && !proxy.blocked) {
      proxy.blockCount = 0;
    }
  }

  /**
   * Mark a proxy as having a failed request (gradual blocking)
   * @param {string|null} proxyUrl - Proxy URL that failed
   * @returns {boolean} True if proxy is now permanently blocked
   */
  markFailed(proxyUrl) {
    if (this.noProxyMode || proxyUrl === null) return false;

    const proxy = this.proxies.find(p => p.url === proxyUrl);
    if (!proxy) return false;

    proxy.blockCount++;
    if (proxy.blockCount >= this.MAX_BLOCK_COUNT) {
      proxy.blocked = true;
      proxy.busy = false;
      return true;
    }
    return false;
  }

  /**
   * Immediately mark a proxy as blocked (Cloudflare IP block, etc.)
   * @param {string|null} proxyUrl - Proxy URL to block
   * @returns {boolean} True if blocked successfully
   */
  markBlocked(proxyUrl) {
    if (this.noProxyMode || proxyUrl === null) return false;

    const proxy = this.proxies.find(p => p.url === proxyUrl);
    if (!proxy) return false;

    proxy.blocked = true;
    proxy.blockCount = this.MAX_BLOCK_COUNT;
    proxy.busy = false;

    // If all proxies are now blocked, reject all waiters
    const allBlocked = this.proxies.every(p => p.blocked);
    if (allBlocked && this.waitQueue.length > 0) {
      while (this.waitQueue.length > 0) {
        const next = this.waitQueue.shift();
        next(null);
      }
    }

    return true;
  }

  /**
   * Force-block a proxy immediately (after max account retries)
   * @param {string|null} proxyUrl - Proxy URL to block
   * @returns {boolean} True if blocked successfully
   */
  forceBlock(proxyUrl) {
    return this.markBlocked(proxyUrl);
  }

  /**
   * Check if there are any good (non-blocked) proxies left
   * @returns {boolean}
   */
  hasGoodProxies() {
    if (this.noProxyMode) return true;
    return this.proxies.some(p => !p.blocked);
  }

  /**
   * Get concurrency level (number of non-blocked proxies, or 1 if no proxies)
   * @returns {number}
   */
  getConcurrency() {
    if (this.noProxyMode) return 1;
    const available = this.proxies.filter(p => !p.blocked).length;
    return available > 0 ? available : 1;
  }

  /**
   * Reset all proxies for a new loop iteration
   */
  reset() {
    this.proxies.forEach(p => {
      p.blocked = false;
      p.blockCount = 0;
      p.busy = false;
      p.lastUsed = 0;
    });
    // Drain any pending waiters
    while (this.waitQueue.length > 0) {
      const next = this.waitQueue.shift();
      next(null);
    }
  }

  /**
   * Get pool statistics
   */
  getStats() {
    if (this.noProxyMode) {
      return { total: 0, active: 0, idle: 0, blocked: 0, waiting: 0, good: 0, working: 0 };
    }

    const active = this.proxies.filter(p => p.busy && !p.blocked).length;
    const blocked = this.proxies.filter(p => p.blocked).length;
    const good = this.proxies.filter(p => !p.blocked).length;

    return {
      total: this.proxies.length,
      active,
      idle: this.proxies.length - active - blocked,
      blocked,
      waiting: this.waitQueue.length,
      good,
      working: good,
    };
  }
}

export function loadProxies() {
  try {
    const proxyFile = path.join(process.cwd(), 'proxies.txt');
    if (!fs.existsSync(proxyFile)) {
      return [];
    }
    const content = fs.readFileSync(proxyFile, 'utf8');
    return content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line && !line.startsWith('#'));
  } catch (error) {
    console.error(`Failed to load proxies: ${error.message}`);
    return [];
  }
}

export function loadPrivateKeys() {
  const keys = [];
  let index = 1;
  
  while (true) {
    const key = process.env[`PK_${index}`];
    if (!key) break;
    keys.push(key);
    index++;
  }
  
  return keys;
}

export function acquireLock() {
  const lockFile = path.join(process.cwd(), 'data', 'bot.lock');
  
  if (fs.existsSync(lockFile)) {
    const pid = fs.readFileSync(lockFile, 'utf8').trim();
    throw new Error(`Another instance is running (PID: ${pid}). Remove data/bot.lock if this is incorrect.`);
  }
  
  const dir = path.dirname(lockFile);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  fs.writeFileSync(lockFile, process.pid.toString());
}

export function releaseLock() {
  const lockFile = path.join(process.cwd(), 'data', 'bot.lock');
  if (fs.existsSync(lockFile)) {
    fs.unlinkSync(lockFile);
  }
}
