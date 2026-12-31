import test from 'node:test';
import assert from 'node:assert/strict';
import { generalPaymentNotificationIdentity as identity } from '../services/adminNotifications/paymentIdentity';

test('general donation notifications require an unambiguous charge identity', () => {
    const original = identity({ TransactionId: 'charge-101', KevaId: 'order-1' });
    assert.match(original!, /^[a-f0-9]{64}$/);
    assert.equal(identity({ KevaId: 'order-1', transaction_id: ' charge-101 ' }), original);
    assert.notEqual(identity({ TransactionId: 'charge-102', KevaId: 'order-1' }), original);
    assert.equal(identity({ TransactionId: 123 }), identity({ TransactionId: '123' }));
    for (const body of [{}, { KevaId: 'order-1' }, { Approval: '123' }, { Confirmation: '123' },
        { Transaction: '123' }, { TransactionId: {} }, { TransactionId: ['123'] },
        { TransactionId: 0 }, { TransactionId: '000' }, { TransactionId: 1.5 },
        { TransactionId: Number.MAX_SAFE_INTEGER + 1 }, { TransactionId: 'x'.repeat(161) },
        { TransactionId: 'a\nb' }, { TransactionId: 'a', transaction_id: 'b' }]) {
        assert.equal(identity(body), undefined);
    }
});
