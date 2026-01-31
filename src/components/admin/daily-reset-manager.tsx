
'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Loader2, Save, Power, Settings, RefreshCcw, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { getDailyResetSettings, updateDailyResetSettings, type DailyResetSettings, type DailyResetLogEntry, superAdminResetAllDailies } from '@/ai/flows/manage-daily-reset';
import { onSnapshot, collection, query, orderBy, limit, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { format } from 'date-fns';
import { Separator } from '@/components/ui/separator';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function DailyResetManager() {
    const [settings, setSettings] = useState<DailyResetSettings | null>(null);
    const [logEntries, setLogEntries] = useState<DailyResetLogEntry[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isSuperResetting, setIsSuperResetting] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        const fetchSettings = async () => {
            setIsLoading(true);
            const initialSettings = await getDailyResetSettings();
            setSettings(initialSettings);
            setIsLoading(false);
        };
        fetchSettings();
        
        const logQuery = query(collection(db, 'settings', 'dailyReset', 'log'), orderBy('timestamp', 'desc'), limit(20));
        const unsubscribe = onSnapshot(logQuery, (snapshot) => {
            setLogEntries(snapshot.docs.map(doc => doc.data() as DailyResetLogEntry));
        });
        
        return () => unsubscribe();
    }, []);

    const handleSettingChange = (field: keyof DailyResetSettings, value: boolean) => {
        setSettings(prev => prev ? { ...prev, [field]: value } : null);
    };

    const handleSave = async () => {
        if (!settings) return;
        setIsSaving(true);
        try {
            const result = await updateDailyResetSettings(settings);
            if (!result.success) throw new Error(result.error);
            toast({ title: 'Settings Saved', description: 'Daily reset configuration has been updated.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleSuperReset = async () => {
        setIsSuperResetting(true);
        try {
            const result = await superAdminResetAllDailies();
            if (result.success) {
                toast({
                    title: 'Universal Reset Complete',
                    description: result.message,
                });
            } else {
                throw new Error(result.error || 'The universal reset failed.');
            }
        } catch (error: any) {
             toast({
                variant: 'destructive',
                title: 'Universal Reset Failed',
                description: error.message,
                duration: 10000,
            });
        } finally {
            setIsSuperResetting(false);
        }
    };

    
    if (isLoading || !settings) {
        return <Card><CardContent className="p-6"><Loader2 className="mx-auto h-8 w-8 animate-spin" /></CardContent></Card>
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <RefreshCcw className="h-6 w-6 text-primary" />
                    Daily Reset Automation Manager
                </CardTitle>
                <CardDescription>
                    Control the automatic daily reset job. The job is scheduled to run every day at 4:00 AM America/New_York. This time cannot be changed from this panel.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="space-y-4 p-4 border rounded-lg bg-background/50">
                    <div className="flex items-center justify-between rounded-lg border p-4 bg-black/10">
                        <div>
                            <h4 className="font-semibold text-lg">Master Reset Switch</h4>
                            <p className="text-sm text-muted-foreground">Turn the entire daily reset function on or off.</p>
                        </div>
                        <Switch
                            checked={settings.masterEnabled}
                            onCheckedChange={(checked) => handleSettingChange('masterEnabled', checked)}
                        />
                    </div>
                     <div className="space-y-2">
                        <h4 className="font-semibold">Individual Resets</h4>
                        <div className="grid grid-cols-2 gap-4">
                             <div className="flex items-center space-x-2">
                                <Switch id="reset-chapters" checked={settings.resetChapters} onCheckedChange={(c) => handleSettingChange('resetChapters', c)} disabled={!settings.masterEnabled}/>
                                <Label htmlFor="reset-chapters">Reset Chapters</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <Switch id="reset-duels" checked={settings.resetDuels} onCheckedChange={(c) => handleSettingChange('resetDuels', c)} disabled={!settings.masterEnabled}/>
                                <Label htmlFor="reset-duels">Reset Duels</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <Switch id="reset-patrols" checked={settings.resetPatrols} onCheckedChange={(c) => handleSettingChange('resetPatrols', c)} disabled={!settings.masterEnabled}/>
                                <Label htmlFor="reset-patrols">Reset Patrols</Label>
                            </div>
                             <div className="flex items-center space-x-2">
                                <Switch id="reset-training" checked={settings.resetTraining} onCheckedChange={(c) => handleSettingChange('resetTraining', c)} disabled={!settings.masterEnabled}/>
                                <Label htmlFor="reset-training">Reset Daily Training</Label>
                            </div>
                             <div className="flex items-center space-x-2">
                                <Switch id="reset-wheel" checked={settings.resetWheel} onCheckedChange={(c) => handleSettingChange('resetWheel', c)} disabled={!settings.masterEnabled}/>
                                <Label htmlFor="reset-wheel">Reset Fortune's Wheel</Label>
                            </div>
                        </div>
                    </div>
                    <div className="flex justify-end">
                        <Button onClick={handleSave} disabled={isSaving}>
                            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4"/>}
                            Save Settings
                        </Button>
                    </div>
                </div>

                <Separator />
                
                <div className="space-y-4">
                    <h3 className="font-semibold text-lg text-destructive">Universal Reset</h3>
                    <p className="text-sm text-muted-foreground">This action will immediately reset all daily activities for ALL students across ALL guilds. Use with caution.</p>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button variant="destructive" disabled={isSuperResetting}>
                                {isSuperResetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <RefreshCcw className="mr-2 h-4 w-4" />}
                                Initiate Universal Reset
                            </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    This will reset daily activities (Duels, Patrols, Training, Wheel Spins) for every student in the system. This cannot be undone.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={handleSuperReset} disabled={isSuperResetting} className="bg-destructive hover:bg-destructive/90">
                                    {isSuperResetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : 'Yes, Reset Everything'}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
                
                <Separator />

                 <div className="space-y-2">
                    <h4 className="font-semibold">Recent Activity Log</h4>
                    <div className="max-h-60 overflow-y-auto space-y-2 border rounded-md p-2">
                        {logEntries.length === 0 ? (
                            <p className="text-muted-foreground text-center p-4">No recent activity.</p>
                        ) : logEntries.map((log, index) => (
                            <div key={index} className="flex items-start gap-4 p-2 bg-secondary/50 rounded-md">
                                {log.status === 'Success' && <CheckCircle className="h-5 w-5 text-green-500 mt-1 shrink-0"/>}
                                {log.status === 'Failure' && <XCircle className="h-5 w-5 text-destructive mt-1 shrink-0"/>}
                                {log.status === 'Skipped' && <Power className="h-5 w-5 text-yellow-500 mt-1 shrink-0"/>}
                                <div className="flex-grow">
                                    <p className="text-sm">{log.message}</p>
                                    <p className="text-xs text-muted-foreground">{log.timestamp ? format(new Date(log.timestamp.seconds * 1000), 'Pp') : '...'}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
