
'use client';

import { useState, useEffect, useRef } from 'react';
import { onSnapshot, collection, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '../ui/scroll-area';
import { cn } from '@/lib/utils';

interface PatrolLogEntry {
    id: string;
    message: string;
    isPlayerAction?: boolean;
    timestamp: any;
}

export function PatrolLog({ teacherUid, studentUid }: { teacherUid: string; studentUid: string; }) {
    const [log, setLog] = useState<PatrolLogEntry[]>([]);
    const scrollAreaRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!teacherUid || !studentUid) return;

        const logRef = collection(db, 'teachers', teacherUid, 'students', studentUid, 'patrols', 'active_patrol', 'log');
        const q = query(logRef, orderBy('timestamp', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            setLog(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolLogEntry)));
        });

        return () => unsubscribe();
    }, [teacherUid, studentUid]);

    useEffect(() => {
        if (scrollAreaRef.current) {
            scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
        }
    }, [log]);

    return (
        <Card className="flex flex-col h-full bg-card/80 backdrop-blur-sm min-h-[300px]">
            <CardHeader><CardTitle>Combat Log</CardTitle></CardHeader>
            <CardContent className="flex-grow overflow-hidden">
                <ScrollArea ref={scrollAreaRef} className="h-full pr-4">
                    <div className="space-y-2 text-sm">
                        {log.map(entry => (
                            <p key={entry.id} className={cn(entry.isPlayerAction ? 'text-green-300' : 'text-red-300')}>
                                {entry.message}
                            </p>
                        ))}
                    </div>
                </ScrollArea>
            </CardContent>
        </Card>
    );
}
