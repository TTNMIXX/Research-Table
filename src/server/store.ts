import fs from 'node:fs';
import path from 'node:path';
import type { BoardPreferencesFile, LocaleMode, RootPreferences } from '../shared/types';

const DEFAULT_PREFS: BoardPreferencesFile = {
  recentRoots: [],
  perRoot: {},
};

export class PreferencesStore {
  private readonly filePath: string;
  private data: BoardPreferencesFile;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'board-preferences.json');
    this.data = this.load();
  }

  private load(): BoardPreferencesFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        return {
          lastRootDir: typeof raw.lastRootDir === 'string' ? raw.lastRootDir : undefined,
          localeOverride: raw.localeOverride,
          recentRoots: Array.isArray(raw.recentRoots) ? raw.recentRoots.filter((x: unknown) => typeof x === 'string') : [],
          perRoot: raw.perRoot && typeof raw.perRoot === 'object' ? raw.perRoot : {},
        };
      }
    } catch {
      // Ignore corrupted state file and start clean
    }
    return structuredClone(DEFAULT_PREFS);
  }

  private save(): void {
    try {
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Best-effort persistence
    }
  }

  public normalizeKey(rootDir: string): string {
    return path.resolve(rootDir).replace(/\\/g, '/');
  }

  private isSameRootPath(a: string, b: string): boolean {
    if (process.platform === 'win32') {
      return a.toLowerCase() === b.toLowerCase();
    }
    return a === b;
  }

  private findExistingRootKey(norm: string): string {
    if (Object.prototype.hasOwnProperty.call(this.data.perRoot, norm)) {
      return norm;
    }
    if (process.platform === 'win32') {
      const targetLower = norm.toLowerCase();
      for (const existingKey of Object.keys(this.data.perRoot)) {
        if (existingKey.toLowerCase() === targetLower) {
          return existingKey;
        }
      }
    }
    return norm;
  }

  public getLastRootDir(): string | undefined {
    return this.data.lastRootDir;
  }

  public getRecentRoots(): string[] {
    return [...this.data.recentRoots];
  }

  public recordRootVisit(rootDir: string, isDemo = false): void {
    const norm = this.normalizeKey(rootDir);
    if (!isDemo) {
      this.data.lastRootDir = norm;
      this.data.recentRoots = [norm, ...this.data.recentRoots.filter((r) => !this.isSameRootPath(r, norm))].slice(0, 8);
      this.save();
    }
  }

  public getRootPreferences(rootDir: string): RootPreferences {
    const norm = this.normalizeKey(rootDir);
    const key = this.findExistingRootKey(norm);
    const rootPref = this.data.perRoot[key] || {};
    return {
      diffOnly: true,
      selectionPreset: 'smart',
      smoothing: 0.5,
      xAxis: 'step',
      logScale: false,
      ...rootPref,
      localeOverride: rootPref.localeOverride ?? this.data.localeOverride ?? 'auto',
    };
  }

  public updateRootPreferences(rootDir: string, patch: Partial<RootPreferences>): RootPreferences {
    const norm = this.normalizeKey(rootDir);
    const key = this.findExistingRootKey(norm);
    const current = this.data.perRoot[key] || {};
    const next: RootPreferences = {
      ...current,
      ...patch,
    };
    if (patch.localeOverride) {
      this.data.localeOverride = patch.localeOverride as LocaleMode;
    }
    this.data.perRoot[key] = next;
    this.save();
    return this.getRootPreferences(rootDir);
  }
}
