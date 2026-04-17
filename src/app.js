import config from '../config.js';
import { loadAccounts, updateAccount, getAccount, randomSleep } from './utils/helper.js';
import { authenticate, isTokenValid } from './services/auth.js';
import { performDailyCheckin, processTasks } from './services/tasks.js';
import { createApiClient } from './core/api.js';
import { createDashboard, createLogger } from './ui.js';

export async function processAccount(privateKey, proxy, accounts, accountManager, logger, inviteCode, accountIndex) {
  const { Wallet } = await import('ethers');
  const wallet = new Wallet(privateKey);
  const address = wallet.address;
  const shortAddr = `${address.slice(0, 6)}...${address.slice(-4)}`;

  accountManager.updateAccount(shortAddr, { status: 'Starting', progress: 'Starting...', index: accountIndex });

  try {
    let accountData = getAccount(accounts, address);
    let token = accountData?.token;
    let expiresAt = accountData?.expiresAt;

    if (!token || !isTokenValid(expiresAt)) {
      logger.info(`Authenticating...`, shortAddr);
      accountManager.updateAccount(shortAddr, { status: 'Logging In', progress: 'Authenticating...' });

      const authResult = await authenticate(privateKey, proxy, inviteCode, logger);
      token = authResult.token;
      expiresAt = authResult.expiresAt;

      updateAccount(accounts, address, {
        token,
        expiresAt,
        address,
        isNewUser: authResult.isNewUser,
      });

      accountData = getAccount(accounts, address);
    } else {
      logger.info(`Using cached token`, shortAddr);
    }

    const api = createApiClient(proxy);

    accountManager.updateAccount(shortAddr, { status: 'Processing', progress: 'Fetching user info...' });
    const userInfo = await api.getUserInfo(token);

    if (userInfo.code !== 0) {
      throw new Error(`Failed to get user info: ${userInfo.message}`);
    }

    const { totalPoints, availablePoints, completedTasks, totalTasks } = userInfo.data;
    logger.info(`Points: ${totalPoints}, Tasks: ${completedTasks}/${totalTasks}`, shortAddr);

    accountManager.updateAccount(shortAddr, {
      points: totalPoints,
      progress: `Points: ${totalPoints}`,
    });

    updateAccount(accounts, address, {
      totalPoints,
      availablePoints,
      completedTasks,
      totalTasks,
    });

    accountManager.updateAccount(shortAddr, { status: 'Processing', progress: 'Daily check-in...' });
    const checkinResult = await performDailyCheckin(token, proxy, logger);
    
    if (checkinResult.success && !checkinResult.alreadyChecked) {
      updateAccount(accounts, address, {
        lastCheckin: new Date().toISOString(),
        checkinStreak: checkinResult.streak,
      });
    }

    await randomSleep(config.delays.afterTaskComplete, config.delays.afterTaskComplete + 2000);

    accountManager.updateAccount(shortAddr, { status: 'Processing', progress: 'Processing tasks...' });
    const taskResults = await processTasks(token, proxy, logger);
    
    updateAccount(accounts, address, {
      lastTaskRun: new Date().toISOString(),
      taskResults: taskResults.results,
    });

    await randomSleep(config.delays.afterTaskComplete, config.delays.afterTaskComplete + 2000);

    const finalUserInfo = await api.getUserInfo(token);
    if (finalUserInfo.code === 0) {
      const finalPoints = finalUserInfo.data.totalPoints;
      logger.success(`Completed! Final points: ${finalPoints}`, shortAddr);
      
      accountManager.updateAccount(shortAddr, {
        status: 'Complete',
        points: finalPoints,
        progress: `Completed! Points: ${finalPoints}`,
      });

      updateAccount(accounts, address, {
        totalPoints: finalPoints,
        lastCompleted: new Date().toISOString(),
      });
    }

    return { success: true, address, points: finalUserInfo.data?.totalPoints || totalPoints };
  } catch (error) {
    logger.error(`Error: ${error.message}`, shortAddr);
    accountManager.updateAccount(shortAddr, {
      status: 'Error',
      progress: `Error: ${error.message}`,
    });

    return { success: false, address, error: error.message };
  }
}

export async function runBot(privateKeys, proxyPool, inviteCode = '', loopEnabled = false) {
  const dashboard = createDashboard();
  const accountManager = dashboard.accountManager;
  const logger = createLogger(dashboard);

  console.log('\x1b[2J\x1b[H');
  console.log(dashboard.getBanner());

  logger.info(`Starting SimpleChain bot...`);
  logger.info(`Loaded ${privateKeys.length} account(s)`);
  
  dashboard.setTotalAccounts(privateKeys.length);
  dashboard.setTotalProxies(proxyPool.proxies.length);
  dashboard.setLoopState(loopEnabled, 0);
  
  const proxyStats = proxyPool.getStats();
  dashboard.setGlobalProxyStatus(proxyStats);

  const accounts = loadAccounts();
  const results = [];

  const concurrency = proxyPool.getConcurrency();
  logger.info(`Concurrency: ${concurrency} account(s) at a time`);

  const processWithRetry = async (privateKey, accountIndex) => {
    const { Wallet } = await import('ethers');
    const wallet = new Wallet(privateKey);
    const address = wallet.address;
    const shortAddr = `${address.slice(0, 6)}...${address.slice(-4)}`;

    let proxyRetries = 0;
    let currentProxy = null;
    let needsNewProxy = true;

    while (true) {
      try {
        if (needsNewProxy) {
          if (currentProxy !== null) {
            proxyPool.release(currentProxy);
          }

          if (proxyRetries >= 3 && currentProxy !== null) {
            const wasBlocked = proxyPool.forceBlock(currentProxy);
            if (wasBlocked) {
              const stats = proxyPool.getStats();
              logger.warn(`Blocked bad proxy. Pool: ${stats.good} good, ${stats.blocked} blocked`, shortAddr);
              dashboard.setGlobalProxyStatus(stats);
            }

            if (!proxyPool.hasGoodProxies()) {
              logger.error(`All proxies are blocked - cannot continue`, shortAddr);
              accountManager.updateAccount(shortAddr, { status: 'Error', progress: 'No good proxies' });
              return { success: false, address, error: 'All proxies blocked' };
            }

            logger.info(`Waiting for good proxy to become idle...`, shortAddr);
            accountManager.updateAccount(shortAddr, { status: 'Waiting', progress: 'Waiting for good proxy...' });
            dashboard.setProxyStatus(shortAddr, 'Waiting');
            currentProxy = await proxyPool.waitForGoodProxy(30000, 120000);
            proxyRetries = 0;
          } else {
            currentProxy = await proxyPool.acquire();
          }

          needsNewProxy = false;
        }

        dashboard.setProxyStatus(shortAddr, currentProxy ? 'Active' : 'Direct');

        accountManager.updateAccount(shortAddr, {
          status: proxyRetries > 0 ? 'Retrying' : 'Processing',
          progress: proxyRetries > 0 ? `Retry ${proxyRetries}/3` : 'Starting...',
          index: accountIndex,
        });

        const result = await processAccount(privateKey, currentProxy, accounts, accountManager, logger, inviteCode, accountIndex);

        if (result.success && currentProxy) {
          proxyPool.markSuccess(currentProxy);
        }

        if (currentProxy !== null || proxyPool.noProxyMode) {
          proxyPool.release(currentProxy);
          dashboard.setProxyStatus(shortAddr, 'Released');
        }

        const stats = proxyPool.getStats();
        dashboard.setGlobalProxyStatus(stats);

        return result;

      } catch (error) {
        const isNetworkError = error.message && (
          error.message.includes('timeout') ||
          error.message.includes('ECONNRESET') ||
          error.message.includes('ECONNREFUSED') ||
          error.message.includes('ETIMEDOUT') ||
          error.message.includes('502') ||
          error.message.includes('503') ||
          error.message.includes('429') ||
          error.message.includes('proxy') ||
          error.message.includes('All proxies are blocked')
        );

        if (isNetworkError) {
          if (currentProxy) {
            proxyPool.markBlocked(currentProxy);
            const stats = proxyPool.getStats();
            dashboard.setGlobalProxyStatus(stats);
          }

          proxyRetries++;
          const cleanError = error.message.replace(/\n/g, ' ').slice(0, 100);

          if (proxyRetries < 3) {
            logger.warn(`Network error: ${cleanError}. Retrying with same proxy (${proxyRetries}/3)...`, shortAddr);
            await randomSleep(2000, 3000);
            continue;
          } else {
            logger.warn(`Max retries reached. Rotating proxy...`, shortAddr);
            accountManager.updateAccount(shortAddr, { status: 'Waiting', progress: 'Rotating proxy...' });
            dashboard.setProxyStatus(shortAddr, 'Rotating');
            needsNewProxy = true;
            await randomSleep(2000, 3000);
            continue;
          }
        }

        const cleanFatal = error.message.replace(/\n/g, ' ').slice(0, 200);
        logger.error(`Fatal error: ${cleanFatal}`, shortAddr);
        accountManager.updateAccount(shortAddr, { status: 'Error', progress: cleanFatal.slice(0, 30) });

        if (currentProxy !== null || proxyPool.noProxyMode) {
          proxyPool.release(currentProxy);
          dashboard.setProxyStatus(shortAddr, 'Released');
        }

        const stats = proxyPool.getStats();
        dashboard.setGlobalProxyStatus(stats);

        return { success: false, address, error: cleanFatal };
      }
    }
  };

  if (concurrency === 1) {
    for (let i = 0; i < privateKeys.length; i++) {
      const result = await processWithRetry(privateKeys[i], i + 1);
      results.push(result);
      if (i < privateKeys.length - 1) {
        await randomSleep(config.delays.betweenAccounts, config.delays.betweenAccountsMax);
      }
    }
  } else {
    const accountPromises = privateKeys.map((pk, idx) => processWithRetry(pk, idx + 1));
    const allResults = await Promise.all(accountPromises);
    results.push(...allResults);
  }

  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  logger.info(`═══ SUMMARY ═══`);
  logger.info(`Total accounts processed: ${results.length}`);
  logger.success(`Successful: ${successful}`);
  if (failed > 0) {
    logger.error(`Failed: ${failed}`);
  }

  return { results, dashboard };
}
