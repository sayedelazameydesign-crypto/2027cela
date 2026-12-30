import { describe, it, expect } from 'vitest';
import { HELP_TEXT, parseArgs } from './index';

describe('CLI argument parsing', () => {
  it('accepts --input/--workflow as separate values and in --flag=value form', () => {
    expect(parseArgs(['--input', 'a.json']).input).toBe('a.json');
    expect(parseArgs(['--input=a.json']).input).toBe('a.json');
    expect(parseArgs(['--workflow', 'w.ts']).workflow).toBe('w.ts');
    expect(parseArgs(['--workflow=w.ts']).workflow).toBe('w.ts');
  });

  it('parses --json and --help/-h flags', () => {
    expect(parseArgs(['--json']).json).toBe(true);
    expect(parseArgs(['--json']).help).toBe(false);
    expect(parseArgs(['--help']).help).toBe(true);
    expect(parseArgs(['-h']).help).toBe(true);
    expect(parseArgs([])).toEqual({ json: false, help: false });
  });

  it('help text documents --json, the --input= form, and exit codes', () => {
    expect(HELP_TEXT).toContain('--json');
    expect(HELP_TEXT).toContain('--input=<file>');
    expect(HELP_TEXT).toContain('--help');
    expect(HELP_TEXT).toContain('Exit codes');
  });
});
