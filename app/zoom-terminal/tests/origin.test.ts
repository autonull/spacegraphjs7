import { describe, expect, test } from 'vitest';
import { localHosts, localOrigin } from '../server/origin';

const interfaces = {
    lo: [
        {
            address: '127.0.0.1',
            netmask: '255.0.0.0',
            family: 'IPv4' as const,
            mac: '00:00:00:00:00:00',
            internal: true,
            cidr: '127.0.0.1/8',
        },
    ],
    eth0: [
        {
            address: '192.168.1.20',
            netmask: '255.255.255.0',
            family: 'IPv4' as const,
            mac: '00:00:00:00:00:01',
            internal: false,
            cidr: '192.168.1.20/24',
        },
        {
            address: 'fe80::1',
            netmask: 'ffff:ffff:ffff:ffff::',
            family: 'IPv6' as const,
            mac: '00:00:00:00:00:01',
            internal: false,
            cidr: 'fe80::1/64',
            scopeid: 2,
        },
    ],
};

const hosts = localHosts('workstation', interfaces);

describe('localHosts', () => {
    test('admits loopback, this machine and its non-internal interfaces', () => {
        for (const host of ['localhost', '127.0.0.1', '::1', '[::1]', 'workstation'])
            expect(hosts.has(host)).toBe(true);
        expect(hosts.has('192.168.1.20')).toBe(true);
        expect(hosts.has('fe80::1')).toBe(true);
        expect(hosts.has('[fe80::1]')).toBe(true);
    });

    test('does not admit an external interface', () => {
        expect(hosts.has('10.0.0.1')).toBe(false);
        expect(hosts.has('example.com')).toBe(false);
    });
});

describe('localOrigin', () => {
    test('admits this machine by name, loopback and interface address', () => {
        expect(localOrigin('http://localhost:5188', hosts)).toBe(true);
        expect(localOrigin('http://127.0.0.1:5190', hosts)).toBe(true);
        expect(localOrigin('http://[::1]:5188', hosts)).toBe(true);
        expect(localOrigin('http://workstation:5188', hosts)).toBe(true);
        expect(localOrigin('http://192.168.1.20:5188', hosts)).toBe(true);
        expect(localOrigin('http://[fe80::1]:5188', hosts)).toBe(true);
    });

    test('refuses another site, a malformed origin and a foreign address', () => {
        expect(localOrigin('https://example.com', hosts)).toBe(false);
        expect(localOrigin('http://192.168.1.21:5188', hosts)).toBe(false);
        expect(localOrigin('not a url', hosts)).toBe(false);
    });

    test('admits a non-browser client that sends no origin', () => {
        expect(localOrigin(undefined, hosts)).toBe(true);
    });
});
