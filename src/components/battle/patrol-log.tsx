
'use client';

import { useState, useEffect, useRef } from 'react';
import { onSnapshot, collection, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '../ui/scroll-area';
import { cn } from '@/lib/utils';
import { BookOpen } from 'lucide-react';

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
        <Card className="flex flex-col h-full bg-card/80 backdrop-blur-sm">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <BookOpen className="h-5 w-5" />
                    Combat Log
                </CardTitle>
            </CardHeader>
            <CardContent className="flex-grow overflow-hidden">
                <ScrollArea ref={scrollAreaRef} className="h-[200px] pr-4">
                    <div className="space-y-2 text-sm">
                        {log.map(entry => (
                            <p key={entry.id} className={cn(entry.isPlayerAction ? 'text-green-600' : 'text-red-500', 'font-semibold')}>
                                {entry.message}
                            </p>
                        ))}
                    </div>
                </ScrollArea>
            </CardContent>
        </Card>
    );
}
