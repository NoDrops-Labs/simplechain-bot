import fs from 'fs';
import path from 'path';

let config, createLogger, clearLog, checkLog, loadPrivateKeys, loadProxies, ProxyPool, acquireLock, releaseLock, loadAccounts, saveAccounts, runBot;

let dotenv;
try {
  dotenv = await import('dotenv');
  dotenv.config();
} catch (error) {}

const args = process.argv.slice(2);
const isUtilityCommand = args.some(arg => 
  ['--help', '--check-config', '--check-data', '--check-log', '--clear-log', '--clear-data'].includes(arg)
);

if (!isUtilityCommand || args.includes('--setup')) {
  try {
    const configModule = await import('./config.js');
    config = configModule.default;
    
    const loggerModule = await import('./src/utils/logger.js');
    createLogger = loggerModule.createLogger;
    clearLog = loggerModule.clearLog;
    checkLog = loggerModule.checkLog;
    
    const helperModule = await import('./src/utils/helper.js');
    loadPrivateKeys = helperModule.loadPrivateKeys;
    loadProxies = helperModule.loadProxies;
    ProxyPool = helperModule.ProxyPool;
    acquireLock = helperModule.acquireLock;
    releaseLock = helperModule.releaseLock;
    loadAccounts = helperModule.loadAccounts;
    saveAccounts = helperModule.saveAccounts;
    
    if (!args.includes('--setup') && !args.includes('--check-config') && !args.includes('--check-data')) {
      const appModule = await import('./src/app.js');
      runBot = appModule.runBot;
    }
  } catch (error) {
    if (!isUtilityCommand) {
      console.error('Failed to load dependencies. Run "npm install" first.');
      process.exit(1);
    }
  }
}

const logger = createLogger ? createLogger('MAIN', config?.debug) : null;

function showHelp() {
  console.log(`
SimpleChain Bot - Task Automation

Usage:
  node index.js [options]

Options:
  --help              Show this help message
  --setup             Run interactive setup wizard
  --check-config      Validate configuration and show status
  --check-data        Show account data summary
  --check-log         Display log file contents
  --clear-log         Clear log file
  --clear-data        Clear account data

Examples:
  node index.js                    # Run bot
  node index.js --setup            # Interactive setup
  node index.js --check-config     # Check configuration
  node index.js --clear-log        # Clear logs
`);
}

function checkConfig() {
  console.log('Configuration Status:\n');

  const envPath = path.join(process.cwd(), '.env');
  let privateKeyCount = 0;
  let inviteCode = '';
  
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    privateKeyCount = (envContent.match(/^PK_\d+=/gm) || []).length;
    const inviteMatch = envContent.match(/^INVITE_CODE=(.*)$/m);
    inviteCode = inviteMatch ? inviteMatch[1].trim() : '';
  }
  
  console.log(`Private Keys: ${privateKeyCount} found`);

  const proxyPath = path.join(process.cwd(), 'proxies.txt');
  let proxyCount = 0;
  
  if (fs.existsSync(proxyPath)) {
    const proxyContent = fs.readFileSync(proxyPath, 'utf8');
    proxyCount = proxyContent
      .split('\n')
      .filter(line => line.trim() && !line.trim().startsWith('#'))
      .length;
  }
  
  console.log(`Proxies: ${proxyCount} found`);
  console.log(`Invite Code: ${inviteCode ? 'Set' : 'Not set'}`);

  const configPath = path.join(process.cwd(), 'config.js');
  if (fs.existsSync(configPath)) {
    const configContent = fs.readFileSync(configPath, 'utf8');
    
    console.log('\nConfig Settings:');
    
    const debugMatch = configContent.match(/debug:\s*(true|false)/);
    console.log(`  Debug: ${debugMatch ? debugMatch[1] : 'unknown'}`);
    
    const loopMatch = configContent.match(/enableLoop:\s*(true|false)/);
    console.log(`  Loop: ${loopMatch ? loopMatch[1] : 'unknown'}`);
    
    const delayMatch = configContent.match(/loopDelay:\s*(\d+)/);
    console.log(`  Loop Delay: ${delayMatch ? delayMatch[1] : 'unknown'} minutes`);
    
    const retriesMatch = configContent.match(/maxProxyRetries:\s*(\d+)/);
    console.log(`  Max Proxy Retries: ${retriesMatch ? retriesMatch[1] : 'unknown'}`);
  }

  if (privateKeyCount === 0) {
    console.log('\n⚠️  Warning: No private keys found in .env file');
    console.log('   Add PK_1, PK_2, etc. to .env file');
  }

  if (proxyCount === 0) {
    console.log('\n⚠️  Warning: No proxies found in proxies.txt');
    console.log('   Bot will run without proxies (direct connection)');
  }
}

function checkData() {
  const dataFile = path.join(process.cwd(), 'data', 'data.json');
  
  if (!fs.existsSync(dataFile)) {
    console.log('No account data found');
    return;
  }

  const accounts = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const addresses = Object.keys(accounts);

  if (addresses.length === 0) {
    console.log('No account data found');
    return;
  }

  console.log(`\nAccount Data Summary (${addresses.length} accounts):\n`);
  console.log('-'.repeat(100));
  console.log('Address'.padEnd(45) + 'Points'.padEnd(15) + 'Tasks'.padEnd(15) + 'Last Completed');
  console.log('-'.repeat(100));

  for (const addr of addresses) {
    const data = accounts[addr];
    const shortAddr = `${addr.slice(0, 6)}...${addr.slice(-4)}`;
    const points = (data.totalPoints || '0').toString().padEnd(15);
    const tasks = `${data.completedTasks || 0}/${data.totalTasks || 0}`.padEnd(15);
    const lastCompleted = data.lastCompleted ? new Date(data.lastCompleted).toLocaleString() : 'Never';

    console.log(`${addr.padEnd(45)}${points}${tasks}${lastCompleted}`);
  }

  console.log('-'.repeat(100));
}

function clearData() {
  const dataFile = path.join(process.cwd(), 'data', 'data.json');
  
  if (fs.existsSync(dataFile)) {
    fs.unlinkSync(dataFile);
    console.log('Account data cleared');
  } else {
    console.log('No data file found');
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help')) {
    showHelp();
    return;
  }

  if (args.includes('--setup')) {
    try {
      const { runSetup } = await import('./src/utils/setup.js');
      await runSetup(process.cwd());
    } catch (error) {
      console.error('Setup error:', error.message);
      process.exit(1);
    }
    return;
  }

  if (args.includes('--check-config')) {
    checkConfig();
    return;
  }

  if (args.includes('--check-data')) {
    checkData();
    return;
  }

  if (args.includes('--check-log')) {
    const logFile = path.join(process.cwd(), 'logs', 'process.log');
    try {
      if (!fs.existsSync(logFile)) {
        console.log('No log file found');
        return;
      }
      const content = fs.readFileSync(logFile, 'utf8');
      console.log(content);
    } catch (error) {
      console.error(`Failed to read log: ${error.message}`);
    }
    return;
  }

  if (args.includes('--clear-log')) {
    const logFile = path.join(process.cwd(), 'logs', 'process.log');
    try {
      if (fs.existsSync(logFile)) {
        fs.unlinkSync(logFile);
        console.log('Log file cleared');
      }
    } catch (error) {
      console.error(`Failed to clear log: ${error.message}`);
    }
    return;
  }

  if (args.includes('--clear-data')) {
    clearData();
    return;
  }

  try {
    acquireLock();

    const privateKeys = loadPrivateKeys();
    if (privateKeys.length === 0) {
      logger.error('No private keys found. Add PK_1, PK_2, etc. to .env file');
      process.exit(1);
    }

    const proxies = loadProxies();
    const proxyPool = new ProxyPool(proxies);

    if (proxies.length === 0) {
      logger.warn('No proxies found. Running without proxies (direct connection)');
    } else {
      logger.info(`Loaded ${proxies.length} proxies`);
    }

    const inviteCode = process.env.INVITE_CODE || '';

    logger.info(`Starting SimpleChain Bot with ${privateKeys.length} accounts`);

    let dashboard = null;

    do {
      const result = await runBot(privateKeys, proxyPool, inviteCode, config.enableLoop);
      dashboard = result.dashboard;

      if (config.enableLoop) {
        const delayMs = config.loopDelay * 60 * 1000;
        logger.info(`Loop enabled. Waiting ${config.loopDelay} minutes before next run...`);
        dashboard.setLoopState(true, delayMs);
        await new Promise(resolve => setTimeout(resolve, delayMs));
        proxyPool.reset();
        dashboard.resetForNewLoop();
      }
    } while (config.enableLoop);

    logger.success('Bot execution completed');
  } catch (error) {
    logger.error(`Fatal error: ${error.message}`);
    process.exit(1);
  } finally {
    releaseLock();
  }
}

process.on('SIGINT', () => {
  logger.info('Received SIGINT, shutting down...');
  releaseLock();
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Received SIGTERM, shutting down...');
  releaseLock();
  process.exit(0);
});

main().catch(error => {
  console.error('Unhandled error:', error);
  releaseLock();
  process.exit(1);
});
