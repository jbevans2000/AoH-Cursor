
'use server';
/**
 * @fileOverview A server-side flow for fetching system health logs.
 */
import { Logging } from '@google-cloud/logging';
import { getAdminDb } from '@/lib/firebaseAdmin';
import serviceAccount from '../../lib/firebase-admin-creds.json';

interface LogEntry {
    timestamp: string;
    severity: 'ERROR' | 'WARNING' | 'INFO' | 'DEBUG' | 'NOTICE' | 'CRITICAL' | 'ALERT' | 'EMERGENCY' | 'DEFAULT';
    message: string;
    source: 'Cloud Run' | 'Daily Reset';
}

const logging = new Logging({
    projectId: serviceAccount.project_id,
    credentials: {
        client_email: serviceAccount.client_email,
        private_key: serviceAccount.private_key,
    },
});

async function getCloudRunLogs(severities?: Omit<LogEntry['severity'], 'DEFAULT'>[] | null): Promise<LogEntry[]> {
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    const logName = `logName="projects/${process.env.GOOGLE_CLOUD_PROJECT}/logs/run.googleapis.com%2Fstdout"`;
    const resourceType = 'resource.type="cloud_run_revision"';
    
    let severityFilter = '(severity=ERROR OR severity=WARNING)'; // Default filter
    if (severities && severities.length > 0) {
        severityFilter = `(${severities.map(s => `severity=${s}`).join(' OR ')})`;
    } else if (severities === null) { // Pass null to get all severities
        severityFilter = '';
    }

    const timestampFilter = `timestamp >= "${threeDaysAgo.toISOString()}"`;

    const filter = [logName, resourceType, severityFilter, timestampFilter].filter(Boolean).join(' AND ');

    try {
        const entries = await logging.getEntries({
            filter: filter,
            pageSize: 100, // Increased page size for "All Logs" view
            orderBy: 'timestamp desc',
        });

        return entries[0].map(entry => {
            const payload = entry.data.message || JSON.stringify(entry.data);
            return {
                timestamp: entry.metadata.timestamp?.toString() || new Date().toISOString(),
                severity: (entry.metadata.severity || 'DEFAULT') as LogEntry['severity'],
                message: payload,
                source: 'Cloud Run'
            };
        });
    } catch (error: any) {
        console.error("Failed to fetch Cloud Run logs:", error);
        return [{
            timestamp: new Date().toISOString(),
            severity: 'ERROR',
            message: `Failed to fetch Cloud Run logs. Error: ${error.message}`,
            source: 'Cloud Run'
        }];
    }
}

async function getDailyResetFailures(): Promise<LogEntry[]> {
    try {
        const adminDb = getAdminDb();
        const logCollectionRef = adminDb.collection('settings/dailyReset/log');
        const q = logCollectionRef.where('status', '==', 'Failure').orderBy('timestamp', 'desc').limit(20);
        
        const snapshot = await q.get();

        return snapshot.docs.map(doc => {
            const data = doc.data();
            return {
                timestamp: data.timestamp.toDate().toISOString(),
                severity: 'CRITICAL',
                message: `Daily Reset Failure: ${data.message}`,
                source: 'Daily Reset',
            };
        });
    } catch (error) {
        console.error("Failed to fetch daily reset failures:", error);
        return [];
    }
}

export async function getSystemLogs({ severities }: { severities?: Omit<LogEntry['severity'], 'DEFAULT'>[] | null }): Promise<{ success: boolean; logs: LogEntry[]; error?: string; }> {
    try {
        // Only fetch Cloud Run logs for this function now, reset logs are separate
        const cloudLogs = await getCloudRunLogs(severities);
        const resetLogs = await getDailyResetFailures();
        
        const allLogs = [...cloudLogs, ...resetLogs];
        
        // Sort all logs by timestamp descending
        allLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        return { success: true, logs: allLogs };

    } catch (error: any) {
        console.error("Error fetching system logs:", error);
        return { success: false, logs: [], error: error.message || 'An unknown error occurred.' };
    }
}
