#!/usr/bin/env ts-node

/**
 * Configuration Manager - TypeScript
 * A type-safe configuration management system for modern applications
 */

import * as fs from 'fs';
import * as path from 'path';

interface ConfigSchema {
    [key: string]: any;
}

interface ConfigOptions {
    filePath: string;
    format?: 'json' | 'env';
    createIfMissing?: boolean;
    validate?: boolean;
}

class ConfigManager {
    private config: ConfigSchema = {};
    private filePath: string;
    private format: 'json' | 'env';
    private watchers: Map<string, Array<(value: any) => void>> = new Map();

    constructor(options: ConfigOptions) {
        this.filePath = options.filePath;
        this.format = options.format || 'json';

        if (options.createIfMissing && !fs.existsSync(this.filePath)) {
            this.createDefaultConfig();
        }

        this.load();
    }

    /**
     * Load configuration from file
     */
    private load(): void {
        try {
            if (!fs.existsSync(this.filePath)) {
                throw new Error(`Configuration file not found: ${this.filePath}`);
            }

            const content = fs.readFileSync(this.filePath, 'utf-8');

            if (this.format === 'json') {
                this.config = JSON.parse(content);
            } else if (this.format === 'env') {
                this.config = this.parseEnv(content);
            }

            console.log(`✅ Configuration loaded from: ${this.filePath}`);
        } catch (error) {
            console.error(`❌ Error loading configuration: ${error}`);
            throw error;
        }
    }

    /**
     * Parse .env file format
     */
    private parseEnv(content: string): ConfigSchema {
        const config: ConfigSchema = {};
        const lines = content.split('\n');

        for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed && !trimmed.startsWith('#')) {
                const [key, ...valueParts] = trimmed.split('=');
                if (key) {
                    let value = valueParts.join('=').trim();
                    // Remove quotes if present
                    value = value.replace(/^["']|["']$/g, '');
                    config[key.trim()] = value;
                }
            }
        }

        return config;
    }

    /**
     * Create default configuration file
     */
    private createDefaultConfig(): void {
        const defaultConfig = {
            app: {
                name: 'MyApp',
                version: '1.0.0',
                environment: 'development'
            },
            server: {
                host: 'localhost',
                port: 3000
            },
            database: {
                host: 'localhost',
                port: 5432,
                name: 'mydb'
            }
        };

        this.saveConfig(defaultConfig);
        console.log(`📝 Created default configuration: ${this.filePath}`);
    }

    /**
     * Get configuration value by key path
     */
    get<T = any>(keyPath: string, defaultValue?: T): T {
        const keys = keyPath.split('.');
        let value: any = this.config;

        for (const key of keys) {
            if (value && typeof value === 'object' && key in value) {
                value = value[key];
            } else {
                return defaultValue as T;
            }
        }

        return value as T;
    }

    /**
     * Set configuration value by key path
     */
    set(keyPath: string, value: any): void {
        const keys = keyPath.split('.');
        const lastKey = keys.pop()!;
        let current: any = this.config;

        for (const key of keys) {
            if (!(key in current)) {
                current[key] = {};
            }
            current = current[key];
        }

        const oldValue = current[lastKey];
        current[lastKey] = value;

        // Notify watchers
        this.notifyWatchers(keyPath, value);

        console.log(`✏️  Updated: ${keyPath} = ${JSON.stringify(value)}`);
    }

    /**
     * Delete configuration key
     */
    delete(keyPath: string): boolean {
        const keys = keyPath.split('.');
        const lastKey = keys.pop()!;
        let current: any = this.config;

        for (const key of keys) {
            if (!(key in current)) {
                return false;
            }
            current = current[key];
        }

        if (lastKey in current) {
            delete current[lastKey];
            console.log(`🗑️  Deleted: ${keyPath}`);
            return true;
        }

        return false;
    }

    /**
     * Check if key exists
     */
    has(keyPath: string): boolean {
        const keys = keyPath.split('.');
        let value: any = this.config;

        for (const key of keys) {
            if (value && typeof value === 'object' && key in value) {
                value = value[key];
            } else {
                return false;
            }
        }

        return true;
    }

    /**
     * Get all configuration
     */
    getAll(): ConfigSchema {
        return JSON.parse(JSON.stringify(this.config));
    }

    /**
     * Save configuration to file
     */
    save(): void {
        this.saveConfig(this.config);
    }

    /**
     * Save specific configuration object
     */
    private saveConfig(config: ConfigSchema): void {
        try {
            let content: string;

            if (this.format === 'json') {
                content = JSON.stringify(config, null, 2);
            } else {
                content = this.stringifyEnv(config);
            }

            fs.writeFileSync(this.filePath, content, 'utf-8');
            console.log(`💾 Configuration saved to: ${this.filePath}`);
        } catch (error) {
            console.error(`❌ Error saving configuration: ${error}`);
            throw error;
        }
    }

    /**
     * Convert config object to .env format
     */
    private stringifyEnv(config: ConfigSchema, prefix: string = ''): string {
        let result = '';

        for (const [key, value] of Object.entries(config)) {
            const fullKey = prefix ? `${prefix}_${key}` : key;

            if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
                result += this.stringifyEnv(value, fullKey);
            } else {
                result += `${fullKey.toUpperCase()}=${value}\n`;
            }
        }

        return result;
    }

    /**
     * Watch for changes to a specific key
     */
    watch(keyPath: string, callback: (value: any) => void): void {
        if (!this.watchers.has(keyPath)) {
            this.watchers.set(keyPath, []);
        }
        this.watchers.get(keyPath)!.push(callback);
    }

    /**
     * Notify watchers of changes
     */
    private notifyWatchers(keyPath: string, value: any): void {
        const callbacks = this.watchers.get(keyPath);
        if (callbacks) {
            callbacks.forEach(callback => callback(value));
        }
    }

    /**
     * Merge another configuration
     */
    merge(otherConfig: ConfigSchema): void {
        this.config = this.deepMerge(this.config, otherConfig);
        console.log(`🔀 Configuration merged`);
    }

    /**
     * Deep merge two objects
     */
    private deepMerge(target: any, source: any): any {
        const result = { ...target };

        for (const key in source) {
            if (source[key] instanceof Object && key in target) {
                result[key] = this.deepMerge(target[key], source[key]);
            } else {
                result[key] = source[key];
            }
        }

        return result;
    }

    /**
     * Export configuration to different format
     */
    export(outputPath: string, format: 'json' | 'env'): void {
        const originalFormat = this.format;
        const originalPath = this.filePath;

        this.format = format;
        this.filePath = outputPath;
        this.save();

        this.format = originalFormat;
        this.filePath = originalPath;

        console.log(`📤 Exported to: ${outputPath} (${format})`);
    }

    /**
     * Validate configuration against schema
     */
    validate(schema: ConfigSchema): boolean {
        // Simple validation - check required keys
        for (const key of Object.keys(schema)) {
            if (!this.has(key)) {
                console.error(`❌ Validation failed: Missing required key "${key}"`);
                return false;
            }
        }

        console.log(`✅ Configuration validated successfully`);
        return true;
    }

    /**
     * Print configuration in a readable format
     */
    print(): void {
        console.log('\n' + '='.repeat(70));
        console.log('CONFIGURATION');
        console.log('='.repeat(70));
        console.log(JSON.stringify(this.config, null, 2));
        console.log('='.repeat(70) + '\n');
    }
}

// CLI usage example
if (require.main === module) {
    const args = process.argv.slice(2);

    if (args.includes('--help') || args.includes('-h')) {
        console.log(`
TypeScript Configuration Manager

Usage:
  ts-node config-manager.ts <command> [options]

Commands:
  get <key>              Get configuration value
  set <key> <value>      Set configuration value
  delete <key>           Delete configuration key
  list                   List all configuration
  export <file> <format> Export to file (json/env)
  validate               Validate configuration

Options:
  --config <file>        Configuration file path
  --format <type>        Format: json or env (default: json)
  --help, -h             Show this help

Examples:
  ts-node config-manager.ts get app.name --config config.json
  ts-node config-manager.ts set server.port 8080 --config config.json
  ts-node config-manager.ts export .env env --config config.json
        `);
        process.exit(0);
    }

    const configPath = args[args.indexOf('--config') + 1] || 'config.json';
    const format = (args[args.indexOf('--format') + 1] || 'json') as 'json' | 'env';

    const manager = new ConfigManager({
        filePath: configPath,
        format,
        createIfMissing: true
    });

    const command = args[0];

    switch (command) {
        case 'get':
            const value = manager.get(args[1]);
            console.log(value);
            break;

        case 'set':
            manager.set(args[1], args[2]);
            manager.save();
            break;

        case 'delete':
            manager.delete(args[1]);
            manager.save();
            break;

        case 'list':
            manager.print();
            break;

        case 'export':
            manager.export(args[1], args[2] as 'json' | 'env');
            break;

        case 'validate':
            manager.validate({});
            break;

        default:
            console.log('Unknown command. Use --help for usage information.');
    }
}

export default ConfigManager;
