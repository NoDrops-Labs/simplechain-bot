import fs from 'fs';
import path from 'path';

const LOG_FILE = path.join(process.cwd(), 'logs', 'process.log');

class Logger {
  constructor(prefix = '', debug = false) {
    this.prefix = prefix;
    this.debugMode = debug;
    this.ensureLogDir();
  }

  ensureLogDir() {
    const dir = path.dirname(LOG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  formatMessage(level, message) {
    const timestamp = new Date().toISOString();
    const prefixStr = this.prefix ? `[${this.prefix}] ` : '';
    return `[${timestamp}] [${level}] ${prefixStr}${message}`;
  }

  writeToFile(message) {
    try {
      fs.appendFileSync(LOG_FILE, message + '\n');
    } catch (error) {
      console.error(`Failed to write to log file: ${error.message}`);
    }
  }

  info(message) {
    const formatted = this.formatMessage('INFO', message);
    console.log(formatted);
    this.writeToFile(formatted);
  }

  warn(message) {
    const formatted = this.formatMessage('WARN', message);
    console.warn(formatted);
    this.writeToFile(formatted);
  }

  error(message) {
    const formatted = this.formatMessage('ERROR', message);
    console.error(formatted);
    this.writeToFile(formatted);
  }

  debug(message) {
    if (!this.debugMode) return;
    const formatted = this.formatMessage('DEBUG', message);
    console.log(formatted);
    this.writeToFile(formatted);
  }

  success(message) {
    const formatted = this.formatMessage('SUCCESS', message);
    console.log(formatted);
    this.writeToFile(formatted);
  }
}

export function createLogger(prefix = '', debug = false) {
  return new Logger(prefix, debug);
}

export function clearLog() {
  try {
    if (fs.existsSync(LOG_FILE)) {
      fs.unlinkSync(LOG_FILE);
      console.log('Log file cleared');
    }
  } catch (error) {
    console.error(`Failed to clear log: ${error.message}`);
  }
}

export function checkLog() {
  try {
    if (!fs.existsSync(LOG_FILE)) {
      console.log('No log file found');
      return;
    }
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    console.log(content);
  } catch (error) {
    console.error(`Failed to read log: ${error.message}`);
  }
}
