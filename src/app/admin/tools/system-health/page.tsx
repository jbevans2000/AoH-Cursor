'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { AdminHeader } from '@/components/admin/admin-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, ServerCrash, ShieldAlert, RefreshCw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getSystemLogs } from '@/ai/flows/get-system-logs';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Severity = 'ERROR' | 'WARNING' | 'INFO' | 'FAILURE' | 'DEBUG' | 'NOTICE' | 'CRITICAL' | 'ALERT' | 'EMERGENCY' | 'DEFAULT';

interface LogEntry {
    timestamp: string;
    severity: Severity;
    message: string;
    source: 'Cloud Run' | 'Daily Reset';
}

export default function SystemHealthPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'errors' | 'all'>('errors');

    const fetchLogs = useCallback(async (tab: typeof activeTab) => {
        setIsLoading(true);
        try {
            let severities: Severity[] | null = ['ERROR', 'WARNING', 'FAILURE'];
            if (tab === 'all') {
                severities = null; // Pass null to get all severities
            }
            
            const result = await getSystemLogs({ severities });
            
            if (result.success) {
                setLogs(result.logs);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Failed to Fetch Logs', description: error.message });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);
    
    useEffect(() => {
        fetchLogs(activeTab);
    }, [activeTab, fetchLogs]);
    
    const getSeverityClasses = (severity: LogEntry['severity']) => {
        switch (severity) {
            case 'ERROR':
            case 'FAILURE':
            case 'CRITICAL':
            case 'ALERT':
            case 'EMERGENCY':
                return 'bg-red-100 dark:bg-red-900/30 border-red-500/50 text-red-800 dark:text-red-200';
            case 'WARNING':
                 return 'bg-yellow-100 dark:bg-yellow-900/30 border-yellow-500/50 text-yellow-800 dark:text-yellow-200';
            case 'NOTICE':
                 return 'bg-blue-100 dark:bg-blue-900/30 border-blue-500/50 text-blue-800 dark:text-blue-200';
            default:
                return 'bg-secondary';
        }
    };

    const getSourceIcon = (source: LogEntry['source']) => {
        switch (source) {
            case 'Cloud Run':
                return <ServerCrash className="h-5 w-5" />;
            case 'Daily Reset':
                return <ShieldAlert className="h-5 w-5" />;
            default:
                return null;
        }
    };

    const renderLogs = (logList: LogEntry[]) => {
        if (isLoading) {
            return (
                <div className="flex justify-center items-center h-64">
                    <Loader2 className="h-12 w-12 animate-spin text-primary" />
                </div>
            );
        }
        if (logList.length === 0) {
            return <p className="text-center text-muted-foreground p-8">No relevant logs found in the last 3 days.</p>;
        }
        return (
            <ScrollArea className="h-[70vh] border rounded-md">
                <div className="p-4 space-y-3">
                    {logList.map((log, index) => (
                        <div key={index} className={cn("p-4 rounded-lg border", getSeverityClasses(log.severity))}>
                            <div className="flex justify-between items-start gap-4">
                                <div className="flex-grow">
                                    <div className="font-bold flex items-center gap-2">
                                        {getSourceIcon(log.source)}
                                        {log.source} - {log.severity}
                                    </div>
                                    <p className="text-xs mt-1">
                                        {format(new Date(log.timestamp), 'PPpp')}
                                    </p>
                                </div>
                            </div>
                            <pre className="mt-2 text-xs font-mono whitespace-pre-wrap bg-background/50 p-2 rounded-md max-h-48 overflow-y-auto">
                                {log.message}
                            </pre>
                        </div>
                    ))}
                </div>
            </ScrollArea>
        );
    };

    return (
        <div className="flex min-h-screen w-full flex-col bg-muted/40">
            <AdminHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-6xl mx-auto space-y-6">
                    <div className="flex justify-between items-center">
                        <Button variant="outline" onClick={() => router.push('/admin/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Admin Dashboard
                        </Button>
                        <Button onClick={() => fetchLogs(activeTab)} disabled={isLoading}>
                            <RefreshCw className={cn("mr-2 h-4 w-4", isLoading && "animate-spin")} />
                            Refresh Logs
                        </Button>
                    </div>
                     <Card>
                        <CardHeader>
                            <CardTitle>System Health Log</CardTitle>
                            <CardDescription>
                                A unified view of recent events from critical system components.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'errors' | 'all')} className="w-full">
                                <TabsList>
                                    <TabsTrigger value="errors">Errors &amp; Warnings</TabsTrigger>
                                    <TabsTrigger value="all">All Logs</TabsTrigger>
                                </TabsList>
                                <TabsContent value="errors" className="mt-4">
                                    {renderLogs(logs)}
                                </TabsContent>
                                <TabsContent value="all" className="mt-4">
                                    {renderLogs(logs)}
                                </TabsContent>
                            </Tabs>
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
