import { formatCount } from 'spacegraphjs/a11y';
import type { Health } from './api';

export type DoctorStatus = 'ok' | 'warn' | 'error';

export type DoctorRow = {
    readonly label: string;
    readonly value: string;
    readonly tone?: DoctorStatus;
};

export type DoctorSection = {
    readonly title: string;
    readonly rows: readonly DoctorRow[];
};

export type DoctorModel = {
    readonly status: DoctorStatus;
    readonly title: string;
    readonly sections: readonly DoctorSection[];
};

const row = (label: string, value: string, tone?: DoctorStatus): DoctorRow => ({
    label,
    value,
    ...(tone ? { tone } : {}),
});

const yes = (value: boolean | undefined): string =>
    value === true ? 'yes' : value === false ? 'no' : 'unknown';

/** One read-only projection of the committed health facts; absent fields hide their row. */
export const doctorModel = (health: Health | undefined, locale?: string): DoctorModel => {
    const count = (value: number): string => (locale ? formatCount(value, locale) : String(value));
    if (!health) {
        return {
            status: 'warn',
            title: 'Doctor — local fixture',
            sections: [
                {
                    title: 'Session',
                    rows: [
                        row('Source', 'local fixture', 'warn'),
                        row(
                            'Diagnostics',
                            'Start the server for live health, provider and capability rows.',
                            'warn',
                        ),
                    ],
                },
            ],
        };
    }
    const status: DoctorStatus =
        !health.ok || health.providerError
            ? 'error'
            : health.observer || health.readOnly
              ? 'warn'
              : 'ok';
    const providerRows = [
        row('Provider', health.provider),
        ...(health.providerMode ? [row('Mode', health.providerMode)] : []),
        ...(health.model ? [row('Model', health.model)] : []),
        ...(health.providerError
            ? [
                  row('Error', health.providerError.error, 'error'),
                  row('Recovery', health.providerError.recovery, 'error'),
              ]
            : []),
    ];
    return {
        status,
        title: health.ok
            ? `Doctor — ${health.provider}`
            : `Doctor — ${health.provider} (unhealthy)`,
        sections: [
            {
                title: 'Server',
                rows: [
                    row('Healthy', yes(health.ok), health.ok ? 'ok' : 'error'),
                    row('Storage', health.storage),
                    row('Conversations', count(health.conversations)),
                    row('Recovered', count(health.recovered)),
                    row('Sleeping tasks', count(health.sleepingTasks)),
                ],
            },
            { title: 'Provider', rows: providerRows },
            {
                title: 'Capabilities',
                rows: [
                    row('Orchestration', yes(health.orchestration)),
                    row('Code mode', yes(health.capabilities?.codemode)),
                    row('Images', yes(health.capabilities?.images)),
                    row('Observer', yes(health.observer)),
                    row('Read only', yes(health.readOnly)),
                    ...(health.observerURL ? [row('Observer URL', health.observerURL)] : []),
                    ...(health.contextWindow === undefined
                        ? []
                        : [row('Context window', count(health.contextWindow))]),
                ],
            },
        ],
    };
};
