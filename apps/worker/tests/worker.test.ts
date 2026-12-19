import { describe, it, expect } from 'vitest';
import { Decimal } from 'decimal.js';

// Unit tests for worker job payload validation & deterministic checksums
import crypto from 'crypto';

describe('Worker job contracts', () => {
  it('computes deterministic SHA-256 checksum for mock payroll export', () => {
    const csv = 'employeeCode,employeeName,netPay,mockAccountRef\nPC-1001,"Aarav Mehta",1000.00,MOCK-IBAN-PC-1001';
    const hash1 = crypto.createHash('sha256').update(csv).digest('hex');
    const hash2 = crypto.createHash('sha256').update(csv).digest('hex');
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });
});
