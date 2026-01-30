
'use server';
/**
 * @fileOverview A server-side flow for fetching system health logs.
 */
import { Logging } from '@google-cloud/logging';
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface LogEntry {
    timestamp: string;
    severity: 'ERROR' | 'WARNING' | 'INFO' | 'FAILURE';
    message: string;
    source: 'Cloud Run' | 'Daily Reset';
}

const logging = new Logging({
    projectId: process.env.GOOGLE_CLOUD_PROJECT,
});

async function getCloudRunLogs(): Promise<LogEntry[]> {
    const logName = `logName="projects/${process.env.GOOGLE_CLOUD_PROJECT}/logs/run.googleapis.com%2Fstdout"`;
    const resourceType = 'resource.type="cloud_run_revision"';
    const severity = '(severity=ERROR OR severity=WARNING)';
    const filter = `${logName} AND ${resourceType} AND ${severity}`;

    try {
        const entries = await logging.getEntries({
            filter: filter,
            pageSize: 50,
            orderBy: 'timestamp desc',
        });

        return entries[0].map(entry => {
            const payload = entry.data.message || JSON.stringify(entry.data);
            return {
                timestamp: entry.metadata.timestamp?.toString() || new Date().toISOString(),
                severity: (entry.metadata.severity || 'INFO') as LogEntry['severity'],
                message: payload,
                source: 'Cloud Run'
            };
        });
    } catch (error) {
        console.error("Failed to fetch Cloud Run logs:", error);
        // Return an empty array or a specific error entry if preferred
        return [{
            timestamp: new Date().toISOString(),
            severity: 'ERROR',
            message: 'Failed to fetch Cloud Run logs. Check service account permissions for "Logs Viewer".',
            source: 'Cloud Run'
        }];
    }
}

async function getDailyResetFailures(): Promise<LogEntry[]> {
    try {
        const logCollectionRef = collection(db, 'settings', 'dailyReset', 'log');
        const q = query(logCollectionRef, where('status', '==', 'Failure'), orderBy('timestamp', 'desc'), limit(20));
        
        const snapshot = await getDocs(q);

        return snapshot.docs.map(doc => {
            const data = doc.data();
            return {
                timestamp: data.timestamp.toDate().toISOString(),
                severity: 'FAILURE',
                message: data.message,
                source: 'Daily Reset',
            };
        });
    } catch (error) {
        console.error("Failed to fetch daily reset failures:", error);
        return [];
    }
}

export async function getSystemLogs(): Promise<{ success: boolean; logs: LogEntry[]; error?: string; }> {
    try {
        const [cloudLogs, resetLogs] = await Promise.all([
            getCloudRunLogs(),
            getDailyResetFailures()
        ]);
        
        const allLogs = [...cloudLogs, ...resetLogs];
        
        // Sort all logs by timestamp descending
        allLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        return { success: true, logs: allLogs };

    } catch (error: any) {
        console.error("Error fetching system logs:", error);
        return { success: false, logs: [], error: error.message || 'An unknown error occurred.' };
    }
}
