
'use client';

import { useState, useEffect } from 'react';
import { onSnapshot, collection, query, where, Timestamp, doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { MessageSquare } from 'lucide-react';

interface BroadcastMessage {
    id: string;
    message: string;
    targetCompanyIds: string[];
    guildId: string;
    sentAt: Timestamp;
    seenBy: string[];
}

interface InstantBroadcastListenerProps {
    student: Student | null;
}

export function InstantBroadcastListener({ student }: InstantBroadcastListenerProps) {
    const [activeBroadcast, setActiveBroadcast] = useState<BroadcastMessage | null>(null);

    useEffect(() => {
        if (!student?.teacherUid) return;

        // Listen for broadcasts created after the component mounts
        const mountTime = Timestamp.now();
        const broadcastQuery = query(
            collection(db, 'teachers', student.teacherUid, 'instantBroadcasts'),
            where('sentAt', '>=', mountTime)
        );

        const unsubscribe = onSnapshot(broadcastQuery, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === 'added') {
                    const broadcast = { id: change.doc.id, ...change.doc.data() } as BroadcastMessage;
                    
                    // Check if this student has already seen this broadcast
                    if (broadcast.seenBy && broadcast.seenBy.includes(student.uid)) {
                        return;
                    }

                    // Check if the broadcast is for this student's guild
                    const studentGuild = student.guildId || 'primary';
                    if (broadcast.guildId !== studentGuild) {
                        return;
                    }

                    // Check if the broadcast is for this student's company
                    const isTargeted = broadcast.targetCompanyIds.includes('all') || 
                                       (student.companyId && broadcast.targetCompanyIds.includes(student.companyId));
                    
                    if (isTargeted) {
                        setActiveBroadcast(broadcast);
                    }
                }
            });
        });

        return () => unsubscribe();
    }, [student]);

    const handleAcknowledge = async () => {
        if (activeBroadcast && student) {
            const broadcastRef = doc(db, 'teachers', student.teacherUid, 'instantBroadcasts', activeBroadcast.id);
            try {
                await updateDoc(broadcastRef, {
                    seenBy: arrayUnion(student.uid)
                });
            } catch (error) {
                console.error("Failed to mark broadcast as seen:", error);
            }
        }
        setActiveBroadcast(null);
    };

    if (!activeBroadcast) {
        return null;
    }

    return (
        <AlertDialog open={true} onOpenChange={() => { /* Controlled by state */ }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2">
                        <MessageSquare className="h-6 w-6 text-primary" />
                        A Message from your Guild Leader
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-lg text-foreground whitespace-pre-wrap pt-4">
                        {activeBroadcast.message}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogAction onClick={handleAcknowledge}>Acknowledge</AlertDialogAction>
            </AlertDialogContent>
        </AlertDialog>
    );
}
